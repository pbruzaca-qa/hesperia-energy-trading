import { describe, expect, it } from "vitest";
import {
  apiGravityToDensityKgM3,
  calculateGasMovementMetrics,
  calculateOilThermalCorrection,
  densityKgM3ToApiGravity,
  validateGasComposition,
  validatePowerReservation,
} from "@/platform/precision-kernel";

describe("precision-kernel: Slice 2 oil VCF, gas composition & power reservations", () => {
  it("converts API gravity and density consistently and separates 15C vs 60F thermal corrections", () => {
    const density = apiGravityToDensityKgM3(33.2);
    expect(density).toBeCloseTo(858.292, 3);
    expect(densityKgM3ToApiGravity(density)).toBeCloseTo(33.2, 2);

    const at15C = calculateOilThermalCorrection({
      observedVolume: 1000,
      observedUnit: "bbl",
      observedTempC: 15,
      apiGravity: 33.2,
    });
    expect(at15C.apiClassification).toBe("LIGHT");
    expect(at15C.vcfTo15C).toBe(1);
    expect(at15C.volume15cBbl).toBe(1000);
    expect(at15C.vcfTo60F).toBeGreaterThan(1);
    expect(at15C.volume60fBbl).not.toBe(at15C.volume15cBbl);

    const fromCubicMeters = calculateOilThermalCorrection({
      observedVolume: 158.987294928,
      observedUnit: "m3",
      observedTempC: 25,
      apiGravity: 33.2,
    });
    expect(fromCubicMeters.observedVolumeBbl).toBeCloseTo(1000, 4);
    expect(fromCubicMeters.vcfTo15C).toBeLessThan(1);
    expect(fromCubicMeters.volume15cBbl).toBeLessThan(1000);
  });

  it("validates dry gas composition within tolerance and computes energy from batch PCS/HHV", () => {
    const valid = validateGasComposition({
      CH4: 91.5,
      C2H6: 5.2,
      CO2: 1.8,
      N2: 1.5,
    });
    expect(valid.totalPct).toBe(100);

    expect(() =>
      validateGasComposition({ CH4: 80, N2: 10 })
    ).toThrow();
    expect(() =>
      validateGasComposition({ C2H6: 90, N2: 10 })
    ).toThrow();

    const mov = calculateGasMovementMetrics({
      volumeSm3: 10000,
      pcsHhvMjPerSm3: 39.5,
      composition: { CH4: 91.5, C2H6: 5.2, CO2: 1.8, N2: 1.5 },
    });
    expect(mov.energyMj).toBe("395000.0000");
    expect(Number(mov.energyMmbtu)).toBeCloseTo(395000 / 1055.05585262, 6);
  });

  it("enforces power reservation MW/MWh limits, asset availability and overlap checks", () => {
    const wStart = new Date("2026-12-05T08:00:00.000Z");
    const wEnd = new Date("2026-12-05T12:00:00.000Z"); // 4h

    const ok = validatePowerReservation({
      assetOperationalStatus: "OPERATIONAL",
      installedCapacityMw: 120,
      availableCapacityMw: 120,
      requestedMw: 40,
      requestedMwh: 160,
      windowStart: wStart,
      windowEnd: wEnd,
      existingActiveReservations: [
        {
          reservedMw: 70,
          windowStart: new Date("2026-12-05T09:00:00.000Z"),
          windowEnd: new Date("2026-12-05T11:00:00.000Z"),
        },
      ],
    });
    expect(ok.peakConcurrentMwAfter).toBe(110);
    expect(ok.durationHours).toBe(4);

    // Overlap exceeds 120 MW (70 + 60 = 130 MW)
    expect(() =>
      validatePowerReservation({
        assetOperationalStatus: "OPERATIONAL",
        installedCapacityMw: 120,
        availableCapacityMw: 120,
        requestedMw: 60,
        requestedMwh: 200,
        windowStart: wStart,
        windowEnd: wEnd,
        existingActiveReservations: [
          {
            reservedMw: 70,
            windowStart: new Date("2026-12-05T09:00:00.000Z"),
            windowEnd: new Date("2026-12-05T11:00:00.000Z"),
          },
        ],
      })
    ).toThrow();

    // OUT_OF_SERVICE asset blocked
    expect(() =>
      validatePowerReservation({
        assetOperationalStatus: "OUT_OF_SERVICE",
        installedCapacityMw: 120,
        availableCapacityMw: 120,
        requestedMw: 20,
        requestedMwh: 40,
        windowStart: wStart,
        windowEnd: wEnd,
        existingActiveReservations: [],
      })
    ).toThrow();

    // MWh > MW * durationHours rejected
    expect(() =>
      validatePowerReservation({
        assetOperationalStatus: "OPERATIONAL",
        installedCapacityMw: 120,
        availableCapacityMw: 120,
        requestedMw: 40,
        requestedMwh: 200,
        windowStart: wStart,
        windowEnd: wEnd,
        existingActiveReservations: [],
      })
    ).toThrow();
  });
});