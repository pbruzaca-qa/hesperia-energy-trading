import {
  calculateGasEnergy,
  classifyApiGravity,
  GAS_STANDARD_CONDITION,
  OIL_CONSTANTS,
  type OilApiClassification,
} from "./units";

const WATER_DENSITY_60F_KG_M3 = 999.016;
const CRUDE_THERMAL_K0 = 613.9723;
const GAS_COMPOSITION_MIN_TOTAL_PCT = 99.5;
const GAS_COMPOSITION_MAX_TOTAL_PCT = 100.5;

export function apiGravityToDensityKgM3(apiGravity: number): number {
  if (!Number.isFinite(apiGravity) || apiGravity < 0 || apiGravity > 100) {
    throw new Error(
      `API gravity must be between 0 and 100. Received: ${apiGravity}`
    );
  }
  const sg60 = 141.5 / (apiGravity + 131.5);
  return Number((sg60 * WATER_DENSITY_60F_KG_M3).toFixed(3));
}

export function densityKgM3ToApiGravity(densityKgM3: number): number {
  if (
    !Number.isFinite(densityKgM3) ||
    densityKgM3 <= 500 ||
    densityKgM3 >= 1200
  ) {
    throw new Error(
      `Oil density (kg/m3) must be between 500 and 1200. Received: ${densityKgM3}`
    );
  }
  const sg60 = densityKgM3 / WATER_DENSITY_60F_KG_M3;
  return Number((141.5 / sg60 - 131.5).toFixed(2));
}

function computeVcfForDeltaT(densityKgM3: number, deltaTempC: number): number {
  const alpha = CRUDE_THERMAL_K0 / (densityKgM3 * densityKgM3);
  return Math.exp(-alpha * deltaTempC * (1 + 0.8 * alpha * deltaTempC));
}

export function calculateOilThermalCorrection(params: {
  observedVolume: number;
  observedUnit: "bbl" | "m3";
  observedTempC: number;
  apiGravity: number;
}): {
  observedVolumeBbl: number;
  apiGravity: number;
  densityKgM3: number;
  apiClassification: OilApiClassification;
  vcfTo15C: number;
  vcfTo60F: number;
  volume15cBbl: number;
  volume60fBbl: number;
} {
  if (!Number.isFinite(params.observedVolume) || params.observedVolume <= 0) {
    throw new Error(
      `Observed oil volume must be strictly positive. Received: ${params.observedVolume}`
    );
  }
  if (
    !Number.isFinite(params.observedTempC) ||
    params.observedTempC < -20 ||
    params.observedTempC > 120
  ) {
    throw new Error(
      `Observed oil temperature must be between -20 °C and 120 °C. Received: ${params.observedTempC}`
    );
  }

  const observedVolumeBbl =
    params.observedUnit === "m3"
      ? params.observedVolume / OIL_CONSTANTS.BBL_TO_M3
      : params.observedVolume;

  const densityKgM3 = apiGravityToDensityKgM3(params.apiGravity);
  const apiClassification = classifyApiGravity(params.apiGravity);

  const delta15C = params.observedTempC - OIL_CONSTANTS.INTERNAL_TEMP_REF_C;
  const temp60FInC = ((OIL_CONSTANTS.CONTRACT_ALT_TEMP_REF_F - 32) * 5) / 9;
  const delta60F = params.observedTempC - temp60FInC;

  const rawVcf15 = computeVcfForDeltaT(densityKgM3, delta15C);
  const rawVcf60 = computeVcfForDeltaT(densityKgM3, delta60F);

  return {
    observedVolumeBbl: Number(observedVolumeBbl.toFixed(4)),
    apiGravity: Number(params.apiGravity.toFixed(2)),
    densityKgM3,
    apiClassification,
    vcfTo15C: Number(rawVcf15.toFixed(6)),
    vcfTo60F: Number(rawVcf60.toFixed(6)),
    volume15cBbl: Number((observedVolumeBbl * rawVcf15).toFixed(4)),
    volume60fBbl: Number((observedVolumeBbl * rawVcf60).toFixed(4)),
  };
}

export function validateGasComposition(
  composition: Record<string, number>
): { totalPct: number; components: Record<string, number> } {
  const entries = Object.entries(composition);
  if (entries.length === 0) {
    throw new Error("Gas composition cannot be empty.");
  }

  let total = 0;
  const normalized: Record<string, number> = {};

  for (const [component, pct] of entries) {
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      throw new Error(
        `Gas component "${component}" must be between 0% and 100%. Received: ${pct}`
      );
    }
    normalized[component] = Number(pct.toFixed(4));
    total += pct;
  }

  const ch4 = normalized.CH4 ?? 0;
  if (ch4 <= 0) {
    throw new Error("Natural gas composition must contain positive CH4 (%).");
  }

  const roundedTotal = Number(total.toFixed(4));
  if (
    roundedTotal < GAS_COMPOSITION_MIN_TOTAL_PCT ||
    roundedTotal > GAS_COMPOSITION_MAX_TOTAL_PCT
  ) {
    throw new Error(
      `Gas composition total must be within ${GAS_COMPOSITION_MIN_TOTAL_PCT}%–${GAS_COMPOSITION_MAX_TOTAL_PCT}%. Received: ${roundedTotal}%`
    );
  }

  return {
    totalPct: roundedTotal,
    components: normalized,
  };
}

export function calculateGasMovementMetrics(params: {
  volumeSm3: number;
  pcsHhvMjPerSm3: number;
  composition: Record<string, number>;
}) {
  if (!Number.isFinite(params.volumeSm3) || params.volumeSm3 <= 0) {
    throw new Error(
      `Gas volume (Sm3) must be strictly positive. Received: ${params.volumeSm3}`
    );
  }
  validateGasComposition(params.composition);

  const energy = calculateGasEnergy({
    volumeSm3: params.volumeSm3,
    pcsHhvMjPerSm3: params.pcsHhvMjPerSm3,
  });

  return {
    volumeSm3: energy.volumeSm3.toFixed(4),
    pcsHhvMjPerSm3: energy.pcsHhvMjPerSm3.toFixed(4),
    energyMj: energy.energyMj.toFixed(4),
    energyMmbtu: energy.energyMmbtu.toFixed(6),
    referenceCondition: GAS_STANDARD_CONDITION,
  };
}

export function validatePowerReservation(params: {
  assetOperationalStatus: "OPERATIONAL" | "DEGRADED" | "OUT_OF_SERVICE";
  installedCapacityMw: number;
  availableCapacityMw: number;
  requestedMw: number;
  requestedMwh: number;
  windowStart: Date;
  windowEnd: Date;
  existingActiveReservations: ReadonlyArray<{
    reservedMw: number;
    windowStart: Date;
    windowEnd: Date;
  }>;
}): {
  peakConcurrentMwAfter: number;
  durationHours: number;
} {
  if (params.assetOperationalStatus === "OUT_OF_SERVICE") {
    throw new Error(
      "Cannot reserve power capacity on an OUT_OF_SERVICE primary asset."
    );
  }

  const startMs = params.windowStart.getTime();
  const endMs = params.windowEnd.getTime();
  if (endMs <= startMs) {
    throw new Error("Reservation windowEnd must be strictly after windowStart.");
  }

  if (!Number.isFinite(params.requestedMw) || params.requestedMw <= 0) {
    throw new Error("Requested power (MW) must be strictly positive.");
  }
  if (!Number.isFinite(params.requestedMwh) || params.requestedMwh <= 0) {
    throw new Error("Requested energy (MWh) must be strictly positive.");
  }

  const durationHours = (endMs - startMs) / 3_600_000;
  const maxEnergyForWindow = params.requestedMw * durationHours;
  if (params.requestedMwh > maxEnergyForWindow + 1e-6) {
    throw new Error(
      `Requested MWh (${params.requestedMwh}) exceeds MW * duration hours (${maxEnergyForWindow.toFixed(4)} MWh).`
    );
  }

  if (params.availableCapacityMw > params.installedCapacityMw + 1e-6) {
    throw new Error(
      "Available capacity (MW) cannot exceed installed capacity (MW)."
    );
  }

  const points: Array<{ time: number; delta: number }> = [];
  for (const res of params.existingActiveReservations) {
    const rStart = Math.max(res.windowStart.getTime(), startMs);
    const rEnd = Math.min(res.windowEnd.getTime(), endMs);
    if (rEnd > rStart) {
      points.push({ time: rStart, delta: res.reservedMw });
      points.push({ time: rEnd, delta: -res.reservedMw });
    }
  }

  // Process ends (-delta) before starts (+delta) at identical timestamps
  points.sort((a, b) => (a.time !== b.time ? a.time - b.time : a.delta - b.delta));

  let currentMw = 0;
  let peakExistingMw = 0;
  for (const pt of points) {
    currentMw += pt.delta;
    if (currentMw > peakExistingMw) {
      peakExistingMw = currentMw;
    }
  }

  const peakConcurrentMwAfter = peakExistingMw + params.requestedMw;
  if (peakConcurrentMwAfter > params.availableCapacityMw + 1e-6) {
    throw new Error(
      `Power reservation exceeds available capacity (${params.availableCapacityMw.toFixed(4)} MW). Peak concurrent demand would reach ${peakConcurrentMwAfter.toFixed(4)} MW.`
    );
  }

  return {
    peakConcurrentMwAfter: Number(peakConcurrentMwAfter.toFixed(4)),
    durationHours: Number(durationHours.toFixed(4)),
  };
}