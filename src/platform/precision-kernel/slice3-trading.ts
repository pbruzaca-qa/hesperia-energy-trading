import { formatScaledDecimal, parseScaledDecimal } from "./capacity";
import { assertSafeMinorAmount } from "./currency";

const QTY_SCALE = 10_000n;

function roundHalfUpBigInt(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new Error("Denominator must be positive.");
  }
  const neg = numerator < 0n;
  const abs = neg ? -numerator : numerator;
  const q = abs / denominator;
  const r = abs % denominator;
  const rounded = r * 2n >= denominator ? q + 1n : q;
  return neg ? -rounded : rounded;
}

export function resolveContractUnitPriceMinor(params: {
  pricingModel: "FIXED" | "FLOATING" | "HYBRID";
  fixedPriceMinor: number | null;
  indexPriceMinor: number | null;
  spreadMinor: number;
}): number {
  assertSafeMinorAmount(params.spreadMinor);

  if (params.pricingModel === "FIXED") {
    if (params.fixedPriceMinor === null) {
      throw new Error("FIXED pricing requires fixedPriceMinor.");
    }
    assertSafeMinorAmount(params.fixedPriceMinor);
    if (params.fixedPriceMinor <= 0) {
      throw new Error("Fixed unit price must be strictly positive.");
    }
    return params.fixedPriceMinor;
  }

  if (params.pricingModel === "FLOATING") {
    if (params.indexPriceMinor === null) {
      throw new Error("FLOATING pricing requires a market index price.");
    }
    assertSafeMinorAmount(params.indexPriceMinor);
    const price = params.indexPriceMinor + params.spreadMinor;
    if (price <= 0) {
      throw new Error("Computed floating unit price must be strictly positive.");
    }
    return assertSafeMinorAmount(price);
  }

  // HYBRID: 50% fixed component + 50% floating index + spread (HALF_UP)
  if (params.fixedPriceMinor === null || params.indexPriceMinor === null) {
    throw new Error(
      "HYBRID pricing requires both fixedPriceMinor and indexPriceMinor."
    );
  }
  assertSafeMinorAmount(params.fixedPriceMinor);
  assertSafeMinorAmount(params.indexPriceMinor);

  const avgComponent = roundHalfUpBigInt(
    BigInt(params.fixedPriceMinor) + BigInt(params.indexPriceMinor),
    2n
  );
  const total = Number(avgComponent + BigInt(params.spreadMinor));
  if (total <= 0) {
    throw new Error("Computed hybrid unit price must be strictly positive.");
  }
  return assertSafeMinorAmount(total);
}

export function computeTradeNotionalMinor(params: {
  unitPriceMinor: number;
  quantity: string;
}): number {
  assertSafeMinorAmount(params.unitPriceMinor);
  if (params.unitPriceMinor <= 0) {
    throw new Error("Unit price must be strictly positive.");
  }

  const qtyScaled = parseScaledDecimal(params.quantity, 4, "Trade quantity");
  if (qtyScaled <= 0n) {
    throw new Error("Trade quantity must be strictly positive.");
  }

  const notional = roundHalfUpBigInt(
    BigInt(params.unitPriceMinor) * qtyScaled,
    QTY_SCALE
  );
  return assertSafeMinorAmount(Number(notional));
}

export function computeScheduleDeviation(params: {
  scheduledQuantity: string;
  deliveredQuantity: string;
}): {
  scheduledQuantity: string;
  deliveredQuantity: string;
  deviationQuantity: string;
  status: "DELIVERED" | "PARTIAL_DEVIATION";
} {
  const scheduledScaled = parseScaledDecimal(
    params.scheduledQuantity,
    4,
    "Scheduled quantity"
  );
  const deliveredScaled = parseScaledDecimal(
    params.deliveredQuantity,
    4,
    "Delivered quantity"
  );

  if (scheduledScaled <= 0n) {
    throw new Error("Scheduled quantity must be strictly positive.");
  }
  if (deliveredScaled < 0n) {
    throw new Error("Delivered quantity cannot be negative.");
  }

  const deviationScaled = scheduledScaled - deliveredScaled;
  return {
    scheduledQuantity: formatScaledDecimal(scheduledScaled, 4),
    deliveredQuantity: formatScaledDecimal(deliveredScaled, 4),
    deviationQuantity: formatScaledDecimal(deviationScaled, 4),
    status: deviationScaled === 0n ? "DELIVERED" : "PARTIAL_DEVIATION",
  };
}