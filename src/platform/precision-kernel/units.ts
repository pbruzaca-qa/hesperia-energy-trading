// Industrial constants locked in Specification 15
export const OIL_CONSTANTS = {
  BBL_TO_M3: 0.158987294928,
  BBL_TO_US_GALLONS: 42,
  BBL_TO_LITERS: 158.987294928,
  INTERNAL_TEMP_REF_C: 15,
  CONTRACT_ALT_TEMP_REF_F: 60,
} as const;

export const GAS_STANDARD_CONDITION = {
  temperatureC: 15,
  pressureKpa: 101.325,
  pressureBar: 1.01325,
  state: "DRY",
} as const;

export const GAS_CONSTANTS = {
  MJ_PER_MMBTU: 1055.05585262,
} as const;

export type OilApiClassification =
  | "LIGHT"
  | "MEDIUM"
  | "HEAVY"
  | "EXTRA_HEAVY";

export type PowerTechnologyType =
  | "THERMAL_GAS"
  | "THERMAL_OIL"
  | "HYDRO"
  | "WIND"
  | "SOLAR";

function assertFiniteNonNegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be a finite non-negative number. Received: ${value}`);
  }
}

function assertFinitePositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a finite positive number. Received: ${value}`);
  }
}

export function bblToM3(barrels: number): number {
  assertFiniteNonNegative(barrels, "Oil volume (bbl)");
  return barrels * OIL_CONSTANTS.BBL_TO_M3;
}

export function m3ToBbl(cubicMeters: number): number {
  assertFiniteNonNegative(cubicMeters, "Oil volume (m3)");
  return cubicMeters / OIL_CONSTANTS.BBL_TO_M3;
}

export function bblToLiters(barrels: number): number {
  assertFiniteNonNegative(barrels, "Oil volume (bbl)");
  return barrels * OIL_CONSTANTS.BBL_TO_LITERS;
}

export function classifyApiGravity(apiGravity: number): OilApiClassification {
  if (!Number.isFinite(apiGravity) || apiGravity < 0) {
    throw new Error(`API gravity must be finite and non-negative. Received: ${apiGravity}`);
  }

  if (apiGravity > 31.1) {
    return "LIGHT";
  }
  if (apiGravity >= 22.3) {
    return "MEDIUM";
  }
  if (apiGravity >= 10) {
    return "HEAVY";
  }
  return "EXTRA_HEAVY";
}

export function calculateGasEnergy(params: {
  volumeSm3: number;
  pcsHhvMjPerSm3: number;
}): {
  volumeSm3: number;
  pcsHhvMjPerSm3: number;
  energyMj: number;
  energyMmbtu: number;
  referenceCondition: typeof GAS_STANDARD_CONDITION;
} {
  const { volumeSm3, pcsHhvMjPerSm3 } = params;
  assertFiniteNonNegative(volumeSm3, "Gas volume (Sm3)");
  assertFinitePositive(pcsHhvMjPerSm3, "Gas PCS/HHV (MJ/Sm3)");

  const energyMj = volumeSm3 * pcsHhvMjPerSm3;
  const energyMmbtu = energyMj / GAS_CONSTANTS.MJ_PER_MMBTU;

  return {
    volumeSm3,
    pcsHhvMjPerSm3,
    energyMj,
    energyMmbtu,
    referenceCondition: GAS_STANDARD_CONDITION,
  };
}

export function calculateAvailabilityPct(params: {
  availableHours: number;
  totalPeriodHours: number;
}): number {
  assertFiniteNonNegative(params.availableHours, "Available hours");
  assertFinitePositive(params.totalPeriodHours, "Total period hours");

  if (params.availableHours > params.totalPeriodHours) {
    throw new Error("Available hours cannot exceed total period hours.");
  }

  return (params.availableHours / params.totalPeriodHours) * 100;
}

export function calculateUtilizationPct(params: {
  utilizedPowerMw: number;
  availableCapacityMw: number;
}): number {
  assertFiniteNonNegative(params.utilizedPowerMw, "Utilized power (MW)");
  assertFinitePositive(params.availableCapacityMw, "Available capacity (MW)");

  if (params.utilizedPowerMw > params.availableCapacityMw) {
    throw new Error("Utilized power cannot exceed available capacity.");
  }

  return (params.utilizedPowerMw / params.availableCapacityMw) * 100;
}

export function calculateCapacityFactorPct(params: {
  energyGeneratedMwh: number;
  installedCapacityMw: number;
  periodHours: number;
}): number {
  assertFiniteNonNegative(params.energyGeneratedMwh, "Energy generated (MWh)");
  assertFinitePositive(params.installedCapacityMw, "Installed capacity (MW)");
  assertFinitePositive(params.periodHours, "Period hours");

  const theoreticalMaxMwh = params.installedCapacityMw * params.periodHours;
  if (params.energyGeneratedMwh > theoreticalMaxMwh) {
    throw new Error("Energy generated cannot exceed theoretical installed capacity output.");
  }

  return (params.energyGeneratedMwh / theoreticalMaxMwh) * 100;
}

export function calculateThermalEfficiencyPct(params: {
  technologyType: PowerTechnologyType;
  electricalOutputMwh: number;
  thermalInputMwh: number;
}): number {
  if (
    params.technologyType !== "THERMAL_GAS" &&
    params.technologyType !== "THERMAL_OIL"
  ) {
    throw new Error(
      `Thermal efficiency is only applicable to thermal technologies. Received: ${params.technologyType}`
    );
  }

  assertFiniteNonNegative(params.electricalOutputMwh, "Electrical output (MWh)");
  assertFinitePositive(params.thermalInputMwh, "Thermal input (MWh)");

  if (params.electricalOutputMwh > params.thermalInputMwh) {
    throw new Error("Electrical output cannot exceed thermal energy input.");
  }

  return (params.electricalOutputMwh / params.thermalInputMwh) * 100;
}