const CAPACITY_SCALE = 10_000n;
const HUNDRED_PCT_SCALED = 1_000_000n; // 100.0000 * 10_000

export type AvailabilityInterval = {
  capacityReductionPct: string;
  startsAt: Date;
  endsAt: Date | null;
  isActive: boolean;
};

export type DowntimeWindow = {
  startsAt: Date;
  endsAt: Date;
};

export type ReliabilityMetricResult =
  | {
      status: "NO_OCCURRENCES";
      valueHours: null;
    }
  | {
      status: "COMPUTED";
      valueHours: number;
    };

function roundScaledBigIntDivision(
  numerator: bigint,
  denominator: bigint
): bigint {
  if (denominator <= 0n) {
    throw new Error("Denominator must be positive.");
  }

  const isNegative = numerator < 0n;
  const absNum = isNegative ? -numerator : numerator;
  const quotient = absNum / denominator;
  const remainder = absNum % denominator;
  const roundedAbs = remainder * 2n >= denominator ? quotient + 1n : quotient;

  return isNegative ? -roundedAbs : roundedAbs;
}

export function parseScaledDecimal(
  rawValue: string,
  decimals = 4,
  label = "Decimal value"
): bigint {
  const trimmed = rawValue.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    throw new Error(`${label} must be a valid decimal string. Received: "${rawValue}"`);
  }

  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [wholePart = "0", fracPart = ""] = unsigned.split(".");
  const combined = BigInt(`${wholePart}${fracPart}`);
  const signedDigits = negative ? -combined : combined;

  if (fracPart.length <= decimals) {
    return signedDigits * 10n ** BigInt(decimals - fracPart.length);
  }

  const divisor = 10n ** BigInt(fracPart.length - decimals);
  return roundScaledBigIntDivision(signedDigits, divisor);
}

export function formatScaledDecimal(value: bigint, decimals = 4): string {
  const negative = value < 0n;
  const absStr = (negative ? -value : value).toString();

  if (decimals === 0) {
    return `${negative ? "-" : ""}${absStr}`;
  }

  const padded = absStr.padStart(decimals + 1, "0");
  const whole = padded.slice(0, padded.length - decimals);
  const frac = padded.slice(padded.length - decimals);
  return `${negative ? "-" : ""}${whole}.${frac}`;
}

/**
 * Resolves the governing capacity reduction percentage across overlapping active
 * availability events without naive additive double counting.
 */
export function resolveEffectiveReductionPct(
  events: readonly AvailabilityInterval[],
  atTime?: Date
): string {
  let maxReductionScaled = 0n;

  for (const event of events) {
    if (!event.isActive) {
      continue;
    }

    if (atTime !== undefined) {
      if (event.startsAt.getTime() > atTime.getTime()) {
        continue;
      }
      if (event.endsAt !== null && event.endsAt.getTime() <= atTime.getTime()) {
        continue;
      }
    }

    const scaledPct = parseScaledDecimal(
      event.capacityReductionPct,
      4,
      "Capacity reduction (%)"
    );

    if (scaledPct < 0n || scaledPct > HUNDRED_PCT_SCALED) {
      throw new Error(
        `Capacity reduction percentage must be between 0 and 100. Received: ${event.capacityReductionPct}`
      );
    }

    if (scaledPct > maxReductionScaled) {
      maxReductionScaled = scaledPct;
    }
  }

  return formatScaledDecimal(maxReductionScaled, 4);
}

export function calculateAvailableCapacityBpd(params: {
  nominalCapacityBpd: string;
  effectiveReductionPct: string;
}): {
  nominalCapacityBpd: string;
  effectiveReductionPct: string;
  availableCapacityBpd: string;
} {
  const nominalScaled = parseScaledDecimal(
    params.nominalCapacityBpd,
    4,
    "Nominal capacity (bpd)"
  );
  if (nominalScaled < 0n) {
    throw new Error("Nominal capacity (bpd) cannot be negative.");
  }

  const reductionScaled = parseScaledDecimal(
    params.effectiveReductionPct,
    4,
    "Effective reduction (%)"
  );
  if (reductionScaled < 0n || reductionScaled > HUNDRED_PCT_SCALED) {
    throw new Error(
      `Effective reduction (%) must be between 0 and 100. Received: ${params.effectiveReductionPct}`
    );
  }

  const remainingFactorScaled = HUNDRED_PCT_SCALED - reductionScaled;
  const availableScaled = roundScaledBigIntDivision(
    nominalScaled * remainingFactorScaled,
    HUNDRED_PCT_SCALED
  );

  return {
    nominalCapacityBpd: formatScaledDecimal(nominalScaled, 4),
    effectiveReductionPct: formatScaledDecimal(reductionScaled, 4),
    availableCapacityBpd: formatScaledDecimal(availableScaled, 4),
  };
}

/**
 * Computes total downtime hours inside [periodStart, periodEnd] by merging
 * overlapping intervals so concurrent outages are never double counted.
 */
export function calculateOverlapSafeDowntimeHours(params: {
  windows: readonly DowntimeWindow[];
  periodStart: Date;
  periodEnd: Date;
}): number {
  const startMs = params.periodStart.getTime();
  const endMs = params.periodEnd.getTime();

  if (endMs <= startMs) {
    throw new Error("periodEnd must be strictly after periodStart.");
  }

  const clipped: Array<{ start: number; end: number }> = [];

  for (const w of params.windows) {
    const wStart = w.startsAt.getTime();
    const wEnd = w.endsAt.getTime();
    if (wEnd < wStart) {
      throw new Error("Downtime window endsAt cannot precede startsAt.");
    }

    const s = Math.max(wStart, startMs);
    const e = Math.min(wEnd, endMs);
    if (e > s) {
      clipped.push({ start: s, end: e });
    }
  }

  if (clipped.length === 0) {
    return 0;
  }

  clipped.sort((a, b) => a.start - b.start);

  const first = clipped[0];
  if (!first) {
    return 0;
  }

  let totalMs = 0;
  let curStart = first.start;
  let curEnd = first.end;

  for (let i = 1; i < clipped.length; i += 1) {
    const next = clipped[i];
    if (!next) {
      continue;
    }

    if (next.start <= curEnd) {
      curEnd = Math.max(curEnd, next.end);
    } else {
      totalMs += curEnd - curStart;
      curStart = next.start;
      curEnd = next.end;
    }
  }

  totalMs += curEnd - curStart;
  return totalMs / 3_600_000;
}

export function calculateMtbfAndMttr(params: {
  operatingHours: number;
  failureCount: number;
  totalRepairHours: number;
  repairCount: number;
}): {
  mtbf: ReliabilityMetricResult;
  mttr: ReliabilityMetricResult;
} {
  if (!Number.isFinite(params.operatingHours) || params.operatingHours < 0) {
    throw new Error("operatingHours must be a finite non-negative number.");
  }
  if (!Number.isInteger(params.failureCount) || params.failureCount < 0) {
    throw new Error("failureCount must be a non-negative integer.");
  }
  if (!Number.isFinite(params.totalRepairHours) || params.totalRepairHours < 0) {
    throw new Error("totalRepairHours must be a finite non-negative number.");
  }
  if (!Number.isInteger(params.repairCount) || params.repairCount < 0) {
    throw new Error("repairCount must be a non-negative integer.");
  }

  const mtbf: ReliabilityMetricResult =
    params.failureCount === 0
      ? { status: "NO_OCCURRENCES", valueHours: null }
      : {
          status: "COMPUTED",
          valueHours:
            Math.round((params.operatingHours / params.failureCount) * 10000) /
            Number(CAPACITY_SCALE),
        };

  const mttr: ReliabilityMetricResult =
    params.repairCount === 0
      ? { status: "NO_OCCURRENCES", valueHours: null }
      : {
          status: "COMPUTED",
          valueHours:
            Math.round((params.totalRepairHours / params.repairCount) * 10000) /
            Number(CAPACITY_SCALE),
        };

  return { mtbf, mttr };
}