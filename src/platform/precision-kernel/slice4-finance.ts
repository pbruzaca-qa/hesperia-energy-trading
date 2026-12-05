import { assertSafeMinorAmount } from "./currency";
import { computeTradeNotionalMinor } from "./slice3-trading";

export type JournalLineCandidate = {
  accountId: string;
  costCenterId: string;
  debitMinor: number;
  creditMinor: number;
};

export function computeSettlementAmountsMinor(params: {
  settledQuantity: string;
  unitPriceMinor: number;
  adjustmentMinor?: number;
}): {
  grossAmountMinor: number;
  adjustmentMinor: number;
  netAmountMinor: number;
} {
  const adjustmentMinor = params.adjustmentMinor ?? 0;
  assertSafeMinorAmount(adjustmentMinor);

  const grossAmountMinor = computeTradeNotionalMinor({
    unitPriceMinor: params.unitPriceMinor,
    quantity: params.settledQuantity,
  });

  const netBigInt = BigInt(grossAmountMinor) + BigInt(adjustmentMinor);
  if (netBigInt <= 0n) {
    throw new Error(
      `Net settlement amount must be strictly positive. Computed: ${netBigInt.toString()}`
    );
  }

  return {
    grossAmountMinor,
    adjustmentMinor,
    netAmountMinor: assertSafeMinorAmount(Number(netBigInt)),
  };
}

export function assertBalancedJournalLines(
  lines: readonly JournalLineCandidate[]
): {
  totalDebitMinor: number;
  totalCreditMinor: number;
} {
  if (lines.length < 2) {
    throw new Error(
      "Double-entry journal posting requires at least 2 balanced lines."
    );
  }

  let debitSum = 0n;
  let creditSum = 0n;

  for (const line of lines) {
    assertSafeMinorAmount(line.debitMinor);
    assertSafeMinorAmount(line.creditMinor);

    if (line.debitMinor < 0 || line.creditMinor < 0) {
      throw new Error("Journal line debit/credit amounts cannot be negative.");
    }
    const hasDebit = line.debitMinor > 0;
    const hasCredit = line.creditMinor > 0;
    if (hasDebit === hasCredit) {
      throw new Error(
        "Each journal line must have either a positive debit or a positive credit, never both or neither."
      );
    }

    debitSum += BigInt(line.debitMinor);
    creditSum += BigInt(line.creditMinor);
  }

  if (debitSum <= 0n || debitSum !== creditSum) {
    throw new Error(
      `Unbalanced double-entry journal: debits=${debitSum.toString()} vs credits=${creditSum.toString()}.`
    );
  }

  return {
    totalDebitMinor: assertSafeMinorAmount(Number(debitSum)),
    totalCreditMinor: assertSafeMinorAmount(Number(creditSum)),
  };
}