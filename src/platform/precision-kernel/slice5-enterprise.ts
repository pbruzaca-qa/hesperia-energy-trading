import { createHash } from "node:crypto";
import { parseScaledDecimal } from "./capacity";
import { assertSafeMinorAmount } from "./currency";

const QTY_SCALE = 10_000n;

export type RiskBand = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type ExploratoryAnomalyType =
  | "VIBRATION_SPIKE"
  | "TRANSIENT_DEGRADED_SENSOR"
  | "ABSENT_TELEMETRY_GAP";

export type ExploratoryAnomalyScenario = {
  seed: string;
  stepIndex: number;
  anomalyType: ExploratoryAnomalyType;
  vibrationValue: string | null;
  quality: "ABNORMAL" | "DEGRADED" | "ABSENT";
  severity: "MEDIUM" | "HIGH" | "CRITICAL";
  summary: string;
};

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

export function computeProcurementEstimateMinor(params: {
  quantity: string;
  unitCostMinor: number;
}): number {
  assertSafeMinorAmount(params.unitCostMinor);
  if (params.unitCostMinor <= 0) {
    throw new Error("Unit cost must be strictly positive.");
  }

  const qtyScaled = parseScaledDecimal(
    params.quantity,
    4,
    "Procurement quantity"
  );
  if (qtyScaled <= 0n) {
    throw new Error("Procurement quantity must be strictly positive.");
  }

  const estimate = roundHalfUpBigInt(
    BigInt(params.unitCostMinor) * qtyScaled,
    QTY_SCALE
  );
  return assertSafeMinorAmount(Number(estimate));
}

export function computeRiskScore(params: {
  likelihoodScore: number;
  impactScore: number;
}): {
  likelihoodScore: number;
  impactScore: number;
  riskScore: number;
  band: RiskBand;
} {
  if (
    !Number.isInteger(params.likelihoodScore) ||
    params.likelihoodScore < 1 ||
    params.likelihoodScore > 5
  ) {
    throw new Error(
      `likelihoodScore must be an integer between 1 and 5. Received: ${params.likelihoodScore}`
    );
  }
  if (
    !Number.isInteger(params.impactScore) ||
    params.impactScore < 1 ||
    params.impactScore > 5
  ) {
    throw new Error(
      `impactScore must be an integer between 1 and 5. Received: ${params.impactScore}`
    );
  }

  const riskScore = params.likelihoodScore * params.impactScore;
  const band: RiskBand =
    riskScore >= 15
      ? "CRITICAL"
      : riskScore >= 10
        ? "HIGH"
        : riskScore >= 5
          ? "MEDIUM"
          : "LOW";

  return {
    likelihoodScore: params.likelihoodScore,
    impactScore: params.impactScore,
    riskScore,
    band,
  };
}

export function computeDocumentChecksumSha256(contentSummary: string): string {
  const normalized = contentSummary.trim();
  if (normalized.length < 3) {
    throw new Error(
      "Document content summary must be at least 3 characters for checksum calculation."
    );
  }
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

function hashSeedToUint32(seedText: string): number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function nextMulberry32(state: number): number {
  let t = (state + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function generateExploratoryAnomaly(params: {
  seed: string;
  stepIndex: number;
}): ExploratoryAnomalyScenario {
  const cleanSeed = params.seed.trim();
  if (!cleanSeed) {
    throw new Error("Exploratory seed must be a non-empty string.");
  }
  if (!Number.isInteger(params.stepIndex) || params.stepIndex < 0) {
    throw new Error("stepIndex must be a non-negative integer.");
  }

  const state = hashSeedToUint32(`${cleanSeed}:${params.stepIndex}`);
  const roll = nextMulberry32(state);
  const offset = nextMulberry32(state ^ 0x9e3779b9);

  if (roll < 0.5) {
    const spikeVal = (7.6 + offset * 2.2).toFixed(6);
    return {
      seed: cleanSeed,
      stepIndex: params.stepIndex,
      anomalyType: "VIBRATION_SPIKE",
      vibrationValue: spikeVal,
      quality: "ABNORMAL",
      severity: "CRITICAL",
      summary: `Seeded exploratory vibration spike (${spikeVal} mm/s) exceeding critical threshold.`,
    };
  }

  if (roll < 0.8) {
    const degradedVal = (4.8 + offset * 1.4).toFixed(6);
    return {
      seed: cleanSeed,
      stepIndex: params.stepIndex,
      anomalyType: "TRANSIENT_DEGRADED_SENSOR",
      vibrationValue: degradedVal,
      quality: "DEGRADED",
      severity: "MEDIUM",
      summary: `Seeded exploratory degraded telemetry reading (${degradedVal} mm/s); should not auto-trigger alarm.`,
    };
  }

  return {
    seed: cleanSeed,
    stepIndex: params.stepIndex,
    anomalyType: "ABSENT_TELEMETRY_GAP",
    vibrationValue: null,
    quality: "ABSENT",
    severity: "HIGH",
    summary:
      "Seeded exploratory ABSENT telemetry dropout (null value); validates Spec 06 missing-data guard.",
  };
}