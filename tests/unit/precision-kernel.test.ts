import { describe, expect, it } from "vitest";
import {
  bblToLiters,
  bblToM3,
  calculateAvailabilityPct,
  calculateCapacityFactorPct,
  calculateGasEnergy,
  calculateThermalEfficiencyPct,
  calculateUtilizationPct,
  classifyApiGravity,
  convertCurrencyMinor,
  formatMinorCurrency,
  GAS_STANDARD_CONDITION,
  m3ToBbl,
  toMinorUnitsFromDecimalString,
} from "@/platform/precision-kernel";

describe("precision-kernel: currency & integer minor units (Spec 16)", () => {
  it("converts decimal strings to integer minor units without floating-point drift", () => {
    expect(toMinorUnitsFromDecimalString("125.37", "USD")).toBe(12537);
    expect(toMinorUnitsFromDecimalString("19.99", "USD")).toBe(1999);
    expect(toMinorUnitsFromDecimalString("0.30", "USD")).toBe(30);
    expect(toMinorUnitsFromDecimalString("-42.50", "EUR")).toBe(-4250);
    expect(toMinorUnitsFromDecimalString("1500", "JPY")).toBe(1500);
    expect(toMinorUnitsFromDecimalString("10.125", "USD", "HALF_UP")).toBe(1013);
    expect(toMinorUnitsFromDecimalString("10.125", "USD", "HALF_EVEN")).toBe(1012);
  });

  it("formats monetary amounts using explicit ISO 4217 codes rather than bare symbols", () => {
    expect(formatMinorCurrency(12537, "USD")).toBe("USD 125.37");
    expect(formatMinorCurrency(5, "USD")).toBe("USD 0.05");
    expect(formatMinorCurrency(-50, "EUR")).toBe("EUR -0.50");
    expect(formatMinorCurrency(1500, "JPY")).toBe("JPY 1500");
  });

  it("converts currencies using exact decimal FX rates and preserves original values", () => {
    const converted = convertCurrencyMinor({
      amountMinor: 10000, // EUR 100.00
      sourceCurrency: "EUR",
      targetCurrency: "USD",
      fxRate: "1.0845",
      roundingMode: "HALF_UP",
    });

    expect(converted.originalAmountMinor).toBe(10000);
    expect(converted.convertedAmountMinor).toBe(10845);
    expect(converted.targetCurrency).toBe("USD");
  });
});

describe("precision-kernel: oil, gas & power industrial units (Spec 15 & 17)", () => {
  it("converts oil barrels and cubic meters using exact Spec 15 factors", () => {
    expect(bblToM3(1)).toBeCloseTo(0.158987294928, 12);
    expect(bblToLiters(1)).toBeCloseTo(158.987294928, 9);
    expect(m3ToBbl(0.158987294928)).toBeCloseTo(1, 12);
  });

  it("classifies oil API gravity strictly along internal reference bands", () => {
    expect(classifyApiGravity(31.2)).toBe("LIGHT");
    expect(classifyApiGravity(31.1)).toBe("MEDIUM");
    expect(classifyApiGravity(22.3)).toBe("MEDIUM");
    expect(classifyApiGravity(22.2)).toBe("HEAVY");
    expect(classifyApiGravity(10)).toBe("HEAVY");
    expect(classifyApiGravity(9.9)).toBe("EXTRA_HEAVY");
  });

  it("calculates gas energy in MJ and MMBtu from batch-specific PCS/HHV", () => {
    const result = calculateGasEnergy({
      volumeSm3: 1000,
      pcsHhvMjPerSm3: 39.5,
    });

    expect(result.energyMj).toBeCloseTo(39500, 10);
    expect(result.energyMmbtu).toBeCloseTo(39500 / 1055.05585262, 10);
    expect(result.referenceCondition).toEqual(GAS_STANDARD_CONDITION);
    expect(() =>
      calculateGasEnergy({ volumeSm3: 1000, pcsHhvMjPerSm3: 0 })
    ).toThrow();
  });

  it("separates availability, utilization, capacity factor and thermal-only efficiency", () => {
    expect(
      calculateAvailabilityPct({ availableHours: 18, totalPeriodHours: 24 })
    ).toBeCloseTo(75, 10);
    expect(
      calculateUtilizationPct({ utilizedPowerMw: 60, availableCapacityMw: 75 })
    ).toBeCloseTo(80, 10);
    expect(
      calculateCapacityFactorPct({
        energyGeneratedMwh: 1200,
        installedCapacityMw: 100,
        periodHours: 24,
      })
    ).toBeCloseTo(50, 10);
    expect(
      calculateThermalEfficiencyPct({
        technologyType: "THERMAL_GAS",
        electricalOutputMwh: 450,
        thermalInputMwh: 1000,
      })
    ).toBeCloseTo(45, 10);
    expect(() =>
      calculateThermalEfficiencyPct({
        technologyType: "SOLAR",
        electricalOutputMwh: 200,
        thermalInputMwh: 1000,
      })
    ).toThrow();
  });
});