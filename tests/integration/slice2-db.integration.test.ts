import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getTestDb, getTestPgPool } from "@/db";
import { assets, powerUnits, workspaces } from "@/db/schema";
import {
  readWorkspaceSnapshot,
} from "@/application/workflows/slice1-workflows";
import {
  advanceSimulatedClock,
  createPowerReservation,
  recordAssetInspection,
  recordGasMovement,
  recordOilMovement,
  recordPowerGeneration,
} from "@/application/workflows/slice2-workflows";
import {
  bootstrapVisitorWorkspaceSession,
  resolveAuthenticatedSession,
} from "@/platform/auth/session";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { z } from "zod";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // Ignore when env vars are injected by CI
  }
}

describe("Vertical Slice 2 — Oil VCF, Gas, Power, Inspections & Clock Gate (hesperia_test)", () => {
  const createdWorkspaceIds: string[] = [];
  let prevQaTokenEnv: string | undefined;

  beforeAll(() => {
    prevQaTokenEnv = process.env.QA_AUTOMATION_TOKEN_ENABLED;
    process.env.QA_AUTOMATION_TOKEN_ENABLED = "true";
  });

  afterAll(async () => {
    const db = getTestDb();
    for (const wsId of createdWorkspaceIds) {
      await db.delete(workspaces).where(eq(workspaces.id, wsId));
    }
    if (prevQaTokenEnv === undefined) {
      delete process.env.QA_AUTOMATION_TOKEN_ENABLED;
    } else {
      process.env.QA_AUTOMATION_TOKEN_ENABLED = prevQaTokenEnv;
    }
    await getTestPgPool().end();
  });

  function qaRequest(url: string, token: string): Request {
    return new Request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hesperia-QA-Token": token,
      },
    });
  }

  it("enforces Oil VCF, Gas batch PCS/composition, Power thermal/overlap rules, Inspections & selective Clock advance", async () => {
    const db = getTestDb();

    const boot = await bootstrapVisitorWorkspaceSession(db, {
      isQaAutomation: true,
    });
    createdWorkspaceIds.push(boot.workspaceId);

    const ctxOps = await resolveAuthenticatedSession(
      db,
      qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
    );
    const snap = await readWorkspaceSnapshot(db, ctxOps);

    const tank = snap.oilTanks[0];
    const gas = snap.gasStreams[0];
    const pwr = snap.powerUnits[0];
    const compAsset = snap.assets.find((a) => a.code === "AST-COMP-01");
    const adminActor = snap.actors.find((a) => a.employeeCode === "ACT-ADM-01");

    if (!tank || !gas || !pwr || !compAsset || !adminActor) {
      throw new Error("Expected Slice 2 baseline entities.");
    }

    // 1. Oil movement in m3 at 25C -> VCF < 1 and distinct 15C vs 60F volumes
    const oilRes = await db.transaction((tx) =>
      recordOilMovement({
        tx,
        ctx: ctxOps,
        input: {
          oilTankId: tank.id,
          movementType: "RECEIPT",
          observedVolume: "158.987294928", // 1000 bbl observed
          observedUnit: "m3",
          observedTempC: "25.00",
          apiGravity: "33.20",
          sourceRef: "INT-OIL-01",
          expectedVersion: tank.version,
        },
      })
    );
    expect(Number(oilRes.movement.vcfFactor)).toBeLessThan(1);
    expect(Number(oilRes.movement.volume15cBbl)).toBeLessThan(1000);
    expect(oilRes.movement.volume15cBbl).not.toBe(
      oilRes.movement.volume60fBbl
    );
    expect(Number(oilRes.tank.physicalVolumeBbl)).toBeGreaterThan(45000);

    // Delivery exceeding physical inventory -> 422
    await expect(
      db.transaction((tx) =>
        recordOilMovement({
          tx,
          ctx: ctxOps,
          input: {
            oilTankId: tank.id,
            movementType: "DELIVERY",
            observedVolume: "90000.0000",
            observedUnit: "bbl",
            observedTempC: "15.00",
            sourceRef: "INT-OIL-OVER",
            expectedVersion: oilRes.tank.version,
          },
        })
      )
    ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR" });

    // 2. Gas movement Sm3 -> MMBtu using batch PCS + invalid composition rejected 422
    const gasRes = await db.transaction((tx) =>
      recordGasMovement({
        tx,
        ctx: ctxOps,
        input: {
          gasStreamId: gas.id,
          movementType: "PRODUCTION",
          volumeSm3: "10000.0000",
          pcsHhvMjPerSm3: "39.5000",
          sourceRef: "INT-GAS-01",
          expectedVersion: gas.version,
        },
      })
    );
    expect(gasRes.movement.energyMj).toBe("395000.0000");
    expect(Number(gasRes.movement.energyMmbtu)).toBeCloseTo(
      395000 / 1055.05585262,
      6
    );
    expect(gasRes.stream.physicalVolumeSm3).toBe("510000.0000");

    await expect(
      db.transaction((tx) =>
        recordGasMovement({
          tx,
          ctx: ctxOps,
          input: {
            gasStreamId: gas.id,
            movementType: "PRODUCTION",
            volumeSm3: "1000.0000",
            composition: { CH4: 50, N2: 10 },
            sourceRef: "INT-GAS-BAD",
            expectedVersion: gasRes.stream.version,
          },
        })
      )
    ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR" });

    // 3. Power generation (thermal efficiency) + non-thermal guard + overlapping reservation conflict
    const pStart = "2026-12-01T08:00:00.000Z";
    const pEnd = "2026-12-01T12:00:00.000Z";
    const genRes = await db.transaction((tx) =>
      recordPowerGeneration({
        tx,
        ctx: ctxOps,
        input: {
          powerUnitId: pwr.id,
          periodStart: pStart,
          periodEnd: pEnd,
          operatingHours: "4.0000",
          energyGeneratedMwh: "360.0000",
          thermalInputMwh: "800.0000",
          expectedVersion: pwr.version,
        },
      })
    );
    expect(genRes.metrics.thermalEfficiencyPct).toBeCloseTo(45, 4);
    expect(genRes.metrics.availabilityPct).toBeCloseTo(100, 4);
    expect(genRes.metrics.utilizationPct).toBeCloseTo(75, 4);
    expect(genRes.metrics.capacityFactorPct).toBeCloseTo(75, 4);

    // Non-thermal SOLAR unit cannot receive thermalInputMwh -> 422
    const [solarUnit] = await db
      .insert(powerUnits)
      .values({
        workspaceId: boot.workspaceId,
        facilityId: boot.summary.facilityId,
        primaryAssetId: compAsset.id,
        code: "PWR-SOLAR-TEST",
        name: "Test Solar Array",
        technologyType: "SOLAR",
        installedCapacityMw: "50.0000",
        availableCapacityMw: "50.0000",
        currentOutputMw: "0.0000",
      })
      .returning();
    if (!solarUnit) throw new Error("Failed to insert test solar unit.");

    await expect(
      db.transaction((tx) =>
        recordPowerGeneration({
          tx,
          ctx: ctxOps,
          input: {
            powerUnitId: solarUnit.id,
            periodStart: pStart,
            periodEnd: pEnd,
            operatingHours: "4.0000",
            energyGeneratedMwh: "100.0000",
            thermalInputMwh: "250.0000",
            expectedVersion: 1,
          },
        })
      )
    ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR" });

    // Power reservation overlap conflict -> 409 STATE_CONFLICT
    const res1 = await db.transaction((tx) =>
      createPowerReservation({
        tx,
        ctx: ctxOps,
        input: {
          powerUnitId: pwr.id,
          referenceCode: "RES-INT-01",
          reservedMw: "70.0000",
          reservedMwh: "280.0000",
          windowStart: "2026-12-02T08:00:00.000Z",
          windowEnd: "2026-12-02T12:00:00.000Z",
          expectedVersion: genRes.powerUnit.version,
        },
      })
    );
    expect(res1.peakConcurrentMwAfter).toBe(70);

    await expect(
      db.transaction((tx) =>
        createPowerReservation({
          tx,
          ctx: ctxOps,
          input: {
            powerUnitId: pwr.id,
            referenceCode: "RES-INT-02",
            reservedMw: "60.0000",
            reservedMwh: "120.0000",
            windowStart: "2026-12-02T09:00:00.000Z",
            windowEnd: "2026-12-02T11:00:00.000Z",
            expectedVersion: genRes.powerUnit.version + 1,
          },
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "STATE_CONFLICT" });

    // 4. Asset inspection
    const insp = await db.transaction((tx) =>
      recordAssetInspection({
        tx,
        ctx: ctxOps,
        input: {
          facilityId: boot.summary.facilityId,
          assetId: compAsset.id,
          rating: "GOOD",
          findings: "Vibration spectrum normal across all bearings.",
        },
      })
    );
    expect(insp.rating).toBe("GOOD");

    // 5. Simulated clock advance: OPS blocked 403; ADMIN advances +15d and triggers PM-COMP01-90D
    const targetIso = new Date(
      boot.simulatedNow.getTime() + 15 * 24 * 3_600_000
    ).toISOString();

    const deniedClock = await executeCommand({
      db,
      request: qaRequest("http://localhost/api/v1/time/advance", boot.rawToken),
      route: "/api/v1/time/advance",
      action: "SIMULATED_CLOCK_ADVANCE",
      entityType: "workspace",
      requiredPermission: "time:advance",
      inputSchema: z.object({
        targetSimulatedNow: z.string(),
        expectedVersion: z.number(),
      }),
      rawInput: { targetSimulatedNow: targetIso, expectedVersion: 1 },
      handler: async () => ({
        data: {},
        audit: {
          action: "SIMULATED_CLOCK_ADVANCE",
          entityType: "workspace",
          entityId: boot.workspaceId,
          beforeState: null,
          afterState: null,
        },
      }),
    });
    expect(deniedClock.status).toBe(403);

    const { sessions } = await import("@/db/schema");
    await db
      .update(sessions)
      .set({ activeActorId: adminActor.id })
      .where(eq(sessions.id, boot.sessionId));

    const ctxAdmin = await resolveAuthenticatedSession(
      db,
      qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
    );

    // Retrogressive clock -> 422
    await expect(
      db.transaction((tx) =>
        advanceSimulatedClock({
          tx,
          ctx: ctxAdmin,
          input: {
            targetSimulatedNow: "2026-11-01T00:00:00.000Z",
            expectedVersion: 1,
          },
        })
      )
    ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR" });

    const clockRes = await db.transaction((tx) =>
      advanceSimulatedClock({
        tx,
        ctx: ctxAdmin,
        input: {
          targetSimulatedNow: targetIso,
          expectedVersion: 1,
        },
      })
    );
    expect(clockRes.processedEventsCount).toBe(1);
    expect(clockRes.generatedWorkOrders.length).toBe(1);
    expect(clockRes.generatedWorkOrders[0]?.orderType).toBe("PREVENTIVE");

    const assetsOrdered = await db
      .select()
      .from(assets)
      .where(eq(assets.workspaceId, boot.workspaceId));
    expect(assetsOrdered.length).toBe(2);
  }, 30_000);
});