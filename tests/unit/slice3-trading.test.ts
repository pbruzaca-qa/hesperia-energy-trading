import { describe, expect, it } from "vitest";
import {
  computeScheduleDeviation,
  computeTradeNotionalMinor,
  resolveContractUnitPriceMinor,
} from "@/platform/precision-kernel";

describe("precision-kernel: Slice 3 pricing, integer notional & schedule deviations", () => {
  it("resolves FIXED, FLOATING and HYBRID unit prices in integer minor units", () => {
    expect(
      resolveContractUnitPriceMinor({
        pricingModel: "FIXED",
        fixedPriceMinor: 7650,
        indexPriceMinor: null,
        spreadMinor: 0,
      })
    ).toBe(7650);

    expect(
      resolveContractUnitPriceMinor({
        pricingModel: "FLOATING",
        fixedPriceMinor: null,
        indexPriceMinor: 340,
        spreadMinor: 50,
      })
    ).toBe(390);

    // HYBRID: (7000 + 6500)/2 + 250 = 6750 + 250 = 7000
    expect(
      resolveContractUnitPriceMinor({
        pricingModel: "HYBRID",
        fixedPriceMinor: 7000,
        indexPriceMinor: 6500,
        spreadMinor: 250,
      })
    ).toBe(7000);
  });

  it("computes exact integer notional in minor currency units without float drift", () => {
    expect(
      computeTradeNotionalMinor({
        unitPriceMinor: 7650, // USD 76.50
        quantity: "500.0000",
      })
    ).toBe(3_825_000); // USD 38,250.00

    expect(
      computeTradeNotionalMinor({
        unitPriceMinor: 1999,
        quantity: "3.0000",
      })
    ).toBe(5997);
  });

  it("computes schedule delivery deviations accurately", () => {
    expect(
      computeScheduleDeviation({
        scheduledQuantity: "500.0000",
        deliveredQuantity: "500.0000",
      })
    ).toEqual({
      scheduledQuantity: "500.0000",
      deliveredQuantity: "500.0000",
      deviationQuantity: "0.0000",
      status: "DELIVERED",
    });

    expect(
      computeScheduleDeviation({
        scheduledQuantity: "500.0000",
        deliveredQuantity: "420.5000",
      })
    ).toEqual({
      scheduledQuantity: "500.0000",
      deliveredQuantity: "420.5000",
      deviationQuantity: "79.5000",
      status: "PARTIAL_DEVIATION",
    });
  });
});