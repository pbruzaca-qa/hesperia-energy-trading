import { describe, expect, it } from "vitest";
import {
  assertBalancedJournalLines,
  computeSettlementAmountsMinor,
  convertCurrencyMinor,
} from "@/platform/precision-kernel";

describe("precision-kernel: Slice 4 settlement math, double-entry balance & FX", () => {
  it("computes exact integer settlement gross/net amounts with adjustments", () => {
    const settled = computeSettlementAmountsMinor({
      settledQuantity: "450.0000",
      unitPriceMinor: 7650, // USD 76.50
      adjustmentMinor: -50_000, // USD -500.00 deviation penalty
    });

    expect(settled.grossAmountMinor).toBe(3_442_500);
    expect(settled.netAmountMinor).toBe(3_392_500);

    expect(() =>
      computeSettlementAmountsMinor({
        settledQuantity: "10.0000",
        unitPriceMinor: 100,
        adjustmentMinor: -1000,
      })
    ).toThrow();
  });

  it("enforces strictly balanced double-entry journal lines in integer minor units", () => {
    const balanced = assertBalancedJournalLines([
      {
        accountId: "1100",
        costCenterId: "CC-OPS-01",
        debitMinor: 3_392_500,
        creditMinor: 0,
      },
      {
        accountId: "4000",
        costCenterId: "CC-OPS-01",
        debitMinor: 0,
        creditMinor: 3_392_500,
      },
    ]);
    expect(balanced.totalDebitMinor).toBe(3_392_500);
    expect(balanced.totalCreditMinor).toBe(3_392_500);

    // Unbalanced rejected
    expect(() =>
      assertBalancedJournalLines([
        {
          accountId: "1100",
          costCenterId: "CC-OPS-01",
          debitMinor: 1000,
          creditMinor: 0,
        },
        {
          accountId: "4000",
          costCenterId: "CC-OPS-01",
          debitMinor: 0,
          creditMinor: 999,
        },
      ])
    ).toThrow();

    // Both debit and credit on same line rejected
    expect(() =>
      assertBalancedJournalLines([
        {
          accountId: "1100",
          costCenterId: "CC-OPS-01",
          debitMinor: 500,
          creditMinor: 500,
        },
        {
          accountId: "4000",
          costCenterId: "CC-OPS-01",
          debitMinor: 0,
          creditMinor: 0,
        },
      ])
    ).toThrow();
  });

  it("converts EUR to USD reporting currency preserving original amount and rate", () => {
    const fx = convertCurrencyMinor({
      amountMinor: 100_000, // EUR 1,000.00
      sourceCurrency: "EUR",
      targetCurrency: "USD",
      fxRate: "1.08450000",
      roundingMode: "HALF_UP",
    });

    expect(fx.originalAmountMinor).toBe(100_000);
    expect(fx.convertedAmountMinor).toBe(108_450);
  });
});