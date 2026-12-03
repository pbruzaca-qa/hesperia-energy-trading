import { describe, expect, it } from "vitest";
import {
  calculateAvailableCapacityBpd,
  calculateMtbfAndMttr,
  calculateOverlapSafeDowntimeHours,
  resolveEffectiveReductionPct,
} from "@/platform/precision-kernel";

describe("precision-kernel: causal capacity & reliability metrics (Spec 17 & Slice 1)", () => {
  it("computes exact available capacity in bpd without floating-point drift", () => {
    const result = calculateAvailableCapacityBpd({
      nominalCapacityBpd: "50000.0000",
      effectiveReductionPct: "36.5500",
    });

    expect(result.nominalCapacityBpd).toBe("50000.0000");
    expect(result.effectiveReductionPct).toBe("36.5500");
    // 50000 * (100 - 36.55) / 100 = 50000 * 0.6345 = 31725.0000
    expect(result.availableCapacityBpd).toBe("31725.0000");
  });

  it("prevents naive additive double counting across overlapping active availability events", () => {
    const t0 = new Date("2026-12-01T10:00:00.000Z");
    const t1 = new Date("2026-12-01T12:00:00.000Z");
    const evalTime = new Date("2026-12-01T11:00:00.000Z");

    const effectivePct = resolveEffectiveReductionPct(
      [
        {
          capacityReductionPct: "40.0000",
          startsAt: t0,
          endsAt: t1,
          isActive: true,
        },
        {
          capacityReductionPct: "25.0000",
          startsAt: t0,
          endsAt: null,
          isActive: true,
        },
        {
          capacityReductionPct: "80.0000",
          startsAt: t0,
          endsAt: null,
          isActive: false,
        },
      ],
      evalTime
    );

    expect(effectivePct).toBe("40.0000");
  });

  it("merges overlapping downtime windows when computing outage hours", () => {
    const periodStart = new Date("2026-12-01T08:00:00.000Z");
    const periodEnd = new Date("2026-12-01T16:00:00.000Z");

    const hours = calculateOverlapSafeDowntimeHours({
      periodStart,
      periodEnd,
      windows: [
        {
          startsAt: new Date("2026-12-01T10:00:00.000Z"),
          endsAt: new Date("2026-12-01T12:00:00.000Z"),
        },
        {
          startsAt: new Date("2026-12-01T11:00:00.000Z"),
          endsAt: new Date("2026-12-01T13:00:00.000Z"),
        },
      ],
    });

    // 10:00..12:00 union 11:00..13:00 = 10:00..13:00 => 3 hours (not 4)
    expect(hours).toBe(3);
  });

  it("handles zero failures/repairs explicitly for MTBF and MTTR", () => {
    const zeroCases = calculateMtbfAndMttr({
      operatingHours: 720,
      failureCount: 0,
      totalRepairHours: 0,
      repairCount: 0,
    });

    expect(zeroCases.mtbf).toEqual({
      status: "NO_OCCURRENCES",
      valueHours: null,
    });
    expect(zeroCases.mttr).toEqual({
      status: "NO_OCCURRENCES",
      valueHours: null,
    });

    const computed = calculateMtbfAndMttr({
      operatingHours: 720,
      failureCount: 3,
      totalRepairHours: 9,
      repairCount: 3,
    });

    expect(computed.mtbf).toEqual({ status: "COMPUTED", valueHours: 240 });
    expect(computed.mttr).toEqual({ status: "COMPUTED", valueHours: 3 });
  });
});