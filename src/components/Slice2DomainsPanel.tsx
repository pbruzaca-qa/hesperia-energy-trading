"use client";

import { useState } from "react";

export type OilTankRow = {
  id: string;
  facilityId: string;
  code: string;
  name: string;
  referenceTemp: "15C" | "60F";
  capacityBbl: string;
  physicalVolumeBbl: string;
  reservedVolumeBbl: string;
  apiGravity: string;
  densityKgM3: string;
  apiClassification: "LIGHT" | "MEDIUM" | "HEAVY" | "EXTRA_HEAVY";
  version: number;
};

export type OilMovementRow = {
  id: string;
  oilTankId: string;
  movementType: "RECEIPT" | "PRODUCTION" | "DELIVERY" | "ADJUSTMENT";
  observedVolume: string;
  observedUnit: "bbl" | "m3";
  observedTempC: string;
  apiGravity: string;
  densityKgM3: string;
  vcfFactor: string;
  volume15cBbl: string;
  volume60fBbl: string;
  sourceRef: string;
  simulatedAt: string;
};

export type GasStreamRow = {
  id: string;
  facilityId: string;
  code: string;
  name: string;
  referenceTempC: string;
  referencePressureKpa: string;
  moistureState: string;
  pcsHhvMjPerSm3: string;
  compositionJson: Record<string, number>;
  physicalVolumeSm3: string;
  reservedVolumeSm3: string;
  version: number;
};

export type GasMovementRow = {
  id: string;
  gasStreamId: string;
  movementType: "PRODUCTION" | "RECEIPT" | "DELIVERY" | "ADJUSTMENT";
  volumeSm3: string;
  pcsHhvMjPerSm3: string;
  energyMj: string;
  energyMmbtu: string;
  sourceRef: string;
  simulatedAt: string;
};

export type PowerUnitRow = {
  id: string;
  facilityId: string;
  primaryAssetId: string;
  code: string;
  name: string;
  technologyType: "THERMAL_GAS" | "THERMAL_OIL" | "HYDRO" | "WIND" | "SOLAR";
  installedCapacityMw: string;
  availableCapacityMw: string;
  currentOutputMw: string;
  version: number;
};

export type PowerGenerationRow = {
  id: string;
  powerUnitId: string;
  periodStart: string;
  periodEnd: string;
  operatingHours: string;
  energyGeneratedMwh: string;
  thermalInputMwh: string | null;
  simulatedAt: string;
};

export type PowerReservationRow = {
  id: string;
  powerUnitId: string;
  referenceCode: string;
  reservedMw: string;
  reservedMwh: string;
  windowStart: string;
  windowEnd: string;
  status: "ACTIVE" | "RELEASED" | "CANCELLED";
  version: number;
};

export type InspectionRow = {
  id: string;
  facilityId: string;
  assetId: string;
  inspectorActorId: string;
  rating: "GOOD" | "FAIR" | "POOR" | "CRITICAL";
  findings: string;
  evidenceRef: string | null;
  simulatedAt: string;
};

export type PreventivePlanRow = {
  id: string;
  facilityId: string;
  assetId: string;
  code: string;
  title: string;
  intervalDays: number;
  nextDueAt: string;
  lastExecutedAt: string | null;
  defaultPriority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  capacityImpactPct: string;
  isActive: boolean;
  version: number;
};

export type TemporalEventRow = {
  id: string;
  eventType: string;
  entityType: string;
  status: "PENDING" | "PROCESSED" | "FAILED";
  simulatedAt: string;
  processedAt: string | null;
};

type Slice2DomainsPanelProps = {
  workspace: {
    id: string;
    simulatedNow: string;
    version: number;
  };
  facilities: Array<{ id: string; code: string }>;
  assets: Array<{ id: string; facilityId: string; code: string; name: string }>;
  oilTanks: OilTankRow[];
  oilMovements: OilMovementRow[];
  gasStreams: GasStreamRow[];
  gasMovements: GasMovementRow[];
  powerUnits: PowerUnitRow[];
  powerGenerationRecords: PowerGenerationRow[];
  powerReservations: PowerReservationRow[];
  inspections: InspectionRow[];
  preventivePlans: PreventivePlanRow[];
  temporalEvents: TemporalEventRow[];
  busyAction: string | null;
  onExecuteCommand: (params: {
    actionName: string;
    endpoint: string;
    method: "POST" | "PUT";
    body?: unknown;
    idempotencyKey?: string;
  }) => Promise<boolean>;
};

function fmtNum(raw: string, decimals = 4): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) return raw;
  return num.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtUtc(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

export function Slice2DomainsPanel(props: Slice2DomainsPanelProps) {
  const primaryTank = props.oilTanks[0] ?? null;
  const primaryGas = props.gasStreams[0] ?? null;
  const primaryPower = props.powerUnits[0] ?? null;
  const defaultAsset = props.assets[0] ?? null;
  const defaultFacility = props.facilities[0] ?? null;

  // Clock form
  const [advanceDays, setAdvanceDays] = useState("15");

  // Oil movement form
  const [oilMovType, setOilMovType] = useState<
    "RECEIPT" | "PRODUCTION" | "DELIVERY" | "ADJUSTMENT"
  >("RECEIPT");
  const [oilObsVol, setOilObsVol] = useState("1000.0000");
  const [oilObsUnit, setOilObsUnit] = useState<"bbl" | "m3">("bbl");
  const [oilObsTempC, setOilObsTempC] = useState("25.00");
  const [oilApiGrav, setOilApiGrav] = useState("33.20");
  const [oilSourceRef, setOilSourceRef] = useState("TANK-TRANSFER-SIM-01");

  // Gas movement form
  const [gasMovType, setGasMovType] = useState<
    "PRODUCTION" | "RECEIPT" | "DELIVERY" | "ADJUSTMENT"
  >("PRODUCTION");
  const [gasVolSm3, setGasVolSm3] = useState("10000.0000");
  const [gasPcs, setGasPcs] = useState("39.5000");
  const [gasSourceRef, setGasSourceRef] = useState("GAS-FLOW-SIM-01");

  // Power generation & reservation forms
  const [pwrHours, setPwrHours] = useState("4.0000");
  const [pwrEnergyMwh, setPwrEnergyMwh] = useState("360.0000");
  const [pwrThermalMwh, setPwrThermalMwh] = useState("800.0000");

  const [resRefCode, setResRefCode] = useState("RES-GT1-PEAK-01");
  const [resMw, setResMw] = useState("40.0000");
  const [resMwh, setResMwh] = useState("160.0000");

  // Inspection form
  const [inspAssetId, setInspAssetId] = useState("");
  const [inspRating, setInspRating] = useState<
    "GOOD" | "FAIR" | "POOR" | "CRITICAL"
  >("GOOD");
  const [inspFindings, setInspFindings] = useState(
    "Routine ultrasonic bearing check within tolerance."
  );

  const selectedInspectionAssetId = inspAssetId || defaultAsset?.id || "";

  async function handleAdvanceClock() {
    const days = Number(advanceDays);
    if (!Number.isFinite(days) || days <= 0) return;
    const baseMs = new Date(props.workspace.simulatedNow).getTime();
    const targetIso = new Date(baseMs + days * 24 * 3_600_000).toISOString();

    await props.onExecuteCommand({
      actionName: `Advance Simulated Clock (+${days}d)`,
      endpoint: "/api/v1/time/advance",
      method: "POST",
      body: {
        targetSimulatedNow: targetIso,
        expectedVersion: props.workspace.version,
      },
      idempotencyKey: `clock-${props.workspace.version}-${days}`,
    });
  }

  async function handleOilMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryTank) return;
    await props.onExecuteCommand({
      actionName: "Record Oil Movement (VCF)",
      endpoint: "/api/v1/oil/movements",
      method: "POST",
      body: {
        oilTankId: primaryTank.id,
        movementType: oilMovType,
        observedVolume: oilObsVol,
        observedUnit: oilObsUnit,
        observedTempC: oilObsTempC,
        apiGravity: oilApiGrav,
        sourceRef: oilSourceRef,
        expectedVersion: primaryTank.version,
      },
      idempotencyKey: `oil-mov-${Date.now()}`,
    });
  }

  async function handleGasMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryGas) return;
    await props.onExecuteCommand({
      actionName: "Record Gas Movement (Sm3 / MMBtu)",
      endpoint: "/api/v1/gas/movements",
      method: "POST",
      body: {
        gasStreamId: primaryGas.id,
        movementType: gasMovType,
        volumeSm3: gasVolSm3,
        pcsHhvMjPerSm3: gasPcs,
        sourceRef: gasSourceRef,
        expectedVersion: primaryGas.version,
      },
      idempotencyKey: `gas-mov-${Date.now()}`,
    });
  }

  async function handlePowerGeneration(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryPower) return;
    const pEnd = new Date(props.workspace.simulatedNow);
    const hrs = Number(pwrHours) || 4;
    const pStart = new Date(pEnd.getTime() - hrs * 3_600_000);

    await props.onExecuteCommand({
      actionName: "Record Power Generation",
      endpoint: "/api/v1/power/generation",
      method: "POST",
      body: {
        powerUnitId: primaryPower.id,
        periodStart: pStart.toISOString(),
        periodEnd: pEnd.toISOString(),
        operatingHours: pwrHours,
        energyGeneratedMwh: pwrEnergyMwh,
        thermalInputMwh: pwrThermalMwh.trim() ? pwrThermalMwh : null,
        expectedVersion: primaryPower.version,
      },
      idempotencyKey: `pwr-gen-${Date.now()}`,
    });
  }

  async function handlePowerReservation(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryPower) return;
    const simMs = new Date(props.workspace.simulatedNow).getTime();
    const wStart = new Date(simMs + 24 * 3_600_000);
    const wEnd = new Date(wStart.getTime() + 4 * 3_600_000);

    await props.onExecuteCommand({
      actionName: "Create Power Capacity Reservation",
      endpoint: "/api/v1/power/reservations",
      method: "POST",
      body: {
        powerUnitId: primaryPower.id,
        referenceCode: resRefCode,
        reservedMw: resMw,
        reservedMwh: resMwh,
        windowStart: wStart.toISOString(),
        windowEnd: wEnd.toISOString(),
        expectedVersion: primaryPower.version,
      },
      idempotencyKey: `pwr-res-${Date.now()}`,
    });
  }

  async function handleRecordInspection(e: React.FormEvent) {
    e.preventDefault();
    const asset =
      props.assets.find((a) => a.id === selectedInspectionAssetId) ??
      defaultAsset;
    const facId = asset?.facilityId ?? defaultFacility?.id;
    if (!asset || !facId) return;

    await props.onExecuteCommand({
      actionName: "Record Asset Inspection",
      endpoint: "/api/v1/maintenance/inspections",
      method: "POST",
      body: {
        facilityId: facId,
        assetId: asset.id,
        rating: inspRating,
        findings: inspFindings,
      },
      idempotencyKey: `insp-${Date.now()}`,
    });
  }

  return (
    <div className="space-y-6">
      {/* Simulated Clock & Preventive Maintenance Schedule */}
      <section className="rounded-lg border border-border bg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-primary">
              Stage 8 — Simulated Clock &amp; Preventive Plans
            </p>
            <p
              className="mt-1 font-mono text-sm text-ink-primary"
              data-testid="clock-simulated-now"
            >
              {fmtUtc(props.workspace.simulatedNow)} (WS v{props.workspace.version})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="clock-days-input" className="sr-only">
              Days to advance
            </label>
            <input
              id="clock-days-input"
              type="number"
              min={1}
              max={365}
              value={advanceDays}
              onChange={(e) => setAdvanceDays(e.target.value)}
              className="w-20 rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink-primary"
            />
            <button
              type="button"
              data-testid="advance-clock-15d-btn"
              onClick={handleAdvanceClock}
              disabled={props.busyAction !== null}
              className="rounded-md bg-brand-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
            >
              Advance Clock (Admin)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
          <div className="rounded border border-border p-3">
            <h3 className="font-semibold uppercase tracking-wide text-ink-secondary">
              Preventive Maintenance Plans
            </h3>
            <ul className="mt-2 space-y-1.5 font-mono">
              {props.preventivePlans.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-ink-primary"
                >
                  <span>
                    {p.code} · {p.defaultPriority} (-{p.capacityImpactPct}%)
                  </span>
                  <span className="text-ink-secondary">
                    Next Due: {fmtUtc(p.nextDueAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded border border-border p-3">
            <h3 className="font-semibold uppercase tracking-wide text-ink-secondary">
              Temporal Event Queue
            </h3>
            <ul className="mt-2 space-y-1.5 font-mono">
              {props.temporalEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-center justify-between gap-2 text-ink-secondary"
                >
                  <span>
                    {ev.eventType} ({fmtUtc(ev.simulatedAt)})
                  </span>
                  <span
                    className={
                      ev.status === "PROCESSED"
                        ? "font-semibold text-semantic-ok"
                        : "font-semibold text-semantic-warn"
                    }
                  >
                    {ev.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Oil Tank (VCF) & Natural Gas (Sm3 / MMBtu) */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Oil Tank */}
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono text-xs uppercase text-ink-muted">
                {primaryTank?.code ?? "OIL TANK"} · Ref{" "}
                {primaryTank?.referenceTemp ?? "15C"} ·{" "}
                {primaryTank?.apiClassification ?? "LIGHT"}
              </p>
              <h2 className="mt-0.5 text-base font-semibold text-ink-primary">
                {primaryTank?.name ?? "Oil Storage Tank"}
              </h2>
            </div>
            <span className="rounded border border-border bg-surface-muted px-2 py-0.5 font-mono text-xs text-ink-secondary">
              {primaryTank ? `${primaryTank.apiGravity} °API` : "—"}
            </span>
          </div>

          <dl className="grid grid-cols-3 gap-2 border-y border-border py-3 text-xs">
            <div>
              <dt className="uppercase text-ink-muted">Physical (bbl)</dt>
              <dd
                className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink-primary"
                data-testid="oil-tank-physical-bbl"
              >
                {primaryTank ? fmtNum(primaryTank.physicalVolumeBbl) : "—"}
              </dd>
            </div>
            <div>
              <dt className="uppercase text-ink-muted">Reserved (bbl)</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink-secondary">
                {primaryTank ? fmtNum(primaryTank.reservedVolumeBbl) : "—"}
              </dd>
            </div>
            <div>
              <dt className="uppercase text-ink-muted">Density (kg/m3)</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink-primary">
                {primaryTank ? primaryTank.densityKgM3 : "—"}
              </dd>
            </div>
          </dl>

          <form onSubmit={handleOilMovement} className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label
                htmlFor="oil-mov-type"
                className="block font-medium text-ink-secondary"
              >
                Movement Type
              </label>
              <select
                id="oil-mov-type"
                value={oilMovType}
                onChange={(e) =>
                  setOilMovType(
                    e.target.value as
                      | "RECEIPT"
                      | "PRODUCTION"
                      | "DELIVERY"
                      | "ADJUSTMENT"
                  )
                }
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
              >
                <option value="RECEIPT">RECEIPT</option>
                <option value="PRODUCTION">PRODUCTION</option>
                <option value="DELIVERY">DELIVERY</option>
                <option value="ADJUSTMENT">ADJUSTMENT</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="oil-mov-vol"
                className="block font-medium text-ink-secondary"
              >
                Observed Volume
              </label>
              <input
                id="oil-mov-vol"
                data-testid="oil-mov-volume-input"
                type="text"
                value={oilObsVol}
                onChange={(e) => setOilObsVol(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono tabular-nums text-ink-primary"
              />
            </div>
            <div>
              <label
                htmlFor="oil-mov-unit"
                className="block font-medium text-ink-secondary"
              >
                Unit
              </label>
              <select
                id="oil-mov-unit"
                data-testid="oil-mov-unit-select"
                value={oilObsUnit}
                onChange={(e) =>
                  setOilObsUnit(e.target.value as "bbl" | "m3")
                }
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
              >
                <option value="bbl">bbl</option>
                <option value="m3">m3</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="oil-mov-temp"
                className="block font-medium text-ink-secondary"
              >
                Observed Temp (°C)
              </label>
              <input
                id="oil-mov-temp"
                data-testid="oil-mov-temp-input"
                type="text"
                value={oilObsTempC}
                onChange={(e) => setOilObsTempC(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono tabular-nums text-ink-primary"
              />
            </div>
            <div>
              <label
                htmlFor="oil-mov-api"
                className="block font-medium text-ink-secondary"
              >
                API Gravity (°API)
              </label>
              <input
                id="oil-mov-api"
                type="text"
                value={oilApiGrav}
                onChange={(e) => setOilApiGrav(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono tabular-nums text-ink-primary"
              />
            </div>
            <div>
              <label
                htmlFor="oil-mov-src"
                className="block font-medium text-ink-secondary"
              >
                Source Ref
              </label>
              <input
                id="oil-mov-src"
                type="text"
                value={oilSourceRef}
                onChange={(e) => setOilSourceRef(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
              />
            </div>
            <div className="col-span-2">
              <button
                type="submit"
                data-testid="submit-oil-mov-btn"
                disabled={props.busyAction !== null}
                className="rounded-md bg-brand-primary px-4 py-1.5 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-50"
              >
                Record Oil Movement
              </button>
            </div>
          </form>

          <div className="max-h-40 overflow-auto rounded border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted text-ink-secondary">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Type</th>
                  <th className="px-2 py-1.5 font-medium">VCF</th>
                  <th className="px-2 py-1.5 font-medium">15°C (bbl)</th>
                  <th className="px-2 py-1.5 font-medium">60°F (bbl)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono">
                {props.oilMovements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-2 py-1">{m.movementType}</td>
                    <td className="px-2 py-1 tabular-nums">{m.vcfFactor}</td>
                    <td className="px-2 py-1 tabular-nums">{m.volume15cBbl}</td>
                    <td className="px-2 py-1 tabular-nums">{m.volume60fBbl}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Natural Gas Stream */}
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono text-xs uppercase text-ink-muted">
                {primaryGas?.code ?? "GAS STREAM"} · {primaryGas?.referenceTempC ?? "15.00"} °C /{" "}
                {primaryGas?.referencePressureKpa ?? "101.325"} kPa /{" "}
                {primaryGas?.moistureState ?? "DRY"}
              </p>
              <h2 className="mt-0.5 text-base font-semibold text-ink-primary">
                {primaryGas?.name ?? "Dry Natural Gas Stream"}
              </h2>
            </div>
            <span className="rounded border border-border bg-surface-muted px-2 py-0.5 font-mono text-xs text-ink-secondary">
              {primaryGas ? `PCS ${primaryGas.pcsHhvMjPerSm3} MJ/Sm3` : "—"}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-2 border-y border-border py-3 text-xs">
            <div>
              <dt className="uppercase text-ink-muted">Physical Volume (Sm3)</dt>
              <dd
                className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink-primary"
                data-testid="gas-physical-sm3"
              >
                {primaryGas ? fmtNum(primaryGas.physicalVolumeSm3) : "—"}
              </dd>
            </div>
            <div>
              <dt className="uppercase text-ink-muted">Composition (Mol %)</dt>
              <dd className="mt-0.5 font-mono text-[11px] text-ink-secondary">
                {primaryGas
                  ? Object.entries(primaryGas.compositionJson)
                      .map(([k, v]) => `${k}:${v}%`)
                      .join(" ")
                  : "—"}
              </dd>
            </div>
          </dl>

          <form onSubmit={handleGasMovement} className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label
                htmlFor="gas-mov-type"
                className="block font-medium text-ink-secondary"
              >
                Movement Type
              </label>
              <select
                id="gas-mov-type"
                value={gasMovType}
                onChange={(e) =>
                  setGasMovType(
                    e.target.value as
                      | "PRODUCTION"
                      | "RECEIPT"
                      | "DELIVERY"
                      | "ADJUSTMENT"
                  )
                }
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
              >
                <option value="PRODUCTION">PRODUCTION</option>
                <option value="RECEIPT">RECEIPT</option>
                <option value="DELIVERY">DELIVERY</option>
                <option value="ADJUSTMENT">ADJUSTMENT</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="gas-mov-vol"
                className="block font-medium text-ink-secondary"
              >
                Volume (Sm3)
              </label>
              <input
                id="gas-mov-vol"
                data-testid="gas-mov-volume-input"
                type="text"
                value={gasVolSm3}
                onChange={(e) => setGasVolSm3(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono tabular-nums text-ink-primary"
              />
            </div>
            <div>
              <label
                htmlFor="gas-mov-pcs"
                className="block font-medium text-ink-secondary"
              >
                Batch PCS/HHV (MJ/Sm3)
              </label>
              <input
                id="gas-mov-pcs"
                type="text"
                value={gasPcs}
                onChange={(e) => setGasPcs(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono tabular-nums text-ink-primary"
              />
            </div>
            <div>
              <label
                htmlFor="gas-mov-src"
                className="block font-medium text-ink-secondary"
              >
                Source Ref
              </label>
              <input
                id="gas-mov-src"
                type="text"
                value={gasSourceRef}
                onChange={(e) => setGasSourceRef(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
              />
            </div>
            <div className="col-span-2">
              <button
                type="submit"
                data-testid="submit-gas-mov-btn"
                disabled={props.busyAction !== null}
                className="rounded-md bg-brand-primary px-4 py-1.5 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-50"
              >
                Record Gas Movement
              </button>
            </div>
          </form>

          <div className="max-h-40 overflow-auto rounded border border-border">
            <table className="w-full text-left text-xs" data-testid="gas-mov-table">
              <thead className="bg-surface-muted text-ink-secondary">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Type</th>
                  <th className="px-2 py-1.5 font-medium">Sm3</th>
                  <th className="px-2 py-1.5 font-medium">PCS</th>
                  <th className="px-2 py-1.5 font-medium">MMBtu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono">
                {props.gasMovements.map((g) => (
                  <tr key={g.id}>
                    <td className="px-2 py-1">{g.movementType}</td>
                    <td className="px-2 py-1 tabular-nums">{g.volumeSm3}</td>
                    <td className="px-2 py-1 tabular-nums">{g.pcsHhvMjPerSm3}</td>
                    <td className="px-2 py-1 tabular-nums">{g.energyMmbtu}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Power Generation & Inspections */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4 lg:col-span-7">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono text-xs uppercase text-ink-muted">
                {primaryPower?.code ?? "POWER"} ·{" "}
                {primaryPower?.technologyType ?? "THERMAL_GAS"}
              </p>
              <h2 className="mt-0.5 text-base font-semibold text-ink-primary">
                {primaryPower?.name ?? "Power Generation Unit"}
              </h2>
            </div>
          </div>

          <dl className="grid grid-cols-3 gap-2 border-y border-border py-3 text-xs">
            <div>
              <dt className="uppercase text-ink-muted">Installed (MW)</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink-primary">
                {primaryPower ? primaryPower.installedCapacityMw : "—"}
              </dd>
            </div>
            <div>
              <dt className="uppercase text-ink-muted">Available (MW)</dt>
              <dd
                className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-semantic-ok"
                data-testid="power-available-mw"
              >
                {primaryPower ? primaryPower.availableCapacityMw : "—"}
              </dd>
            </div>
            <div>
              <dt className="uppercase text-ink-muted">Current Output (MW)</dt>
              <dd
                className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink-primary"
                data-testid="power-output-mw"
              >
                {primaryPower ? primaryPower.currentOutputMw : "—"}
              </dd>
            </div>
          </dl>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
            <form onSubmit={handlePowerGeneration} className="space-y-2.5">
              <h3 className="font-semibold uppercase text-ink-secondary">
                Record Generation (MWh)
              </h3>
              <div>
                <label
                  htmlFor="pwr-hours"
                  className="block font-medium text-ink-secondary"
                >
                  Operating Hours
                </label>
                <input
                  id="pwr-hours"
                  type="text"
                  value={pwrHours}
                  onChange={(e) => setPwrHours(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="pwr-mwh"
                  className="block font-medium text-ink-secondary"
                >
                  Electrical Output (MWh)
                </label>
                <input
                  id="pwr-mwh"
                  data-testid="power-gen-mwh-input"
                  type="text"
                  value={pwrEnergyMwh}
                  onChange={(e) => setPwrEnergyMwh(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="pwr-thermal"
                  className="block font-medium text-ink-secondary"
                >
                  Thermal Input (MWh, thermal-only)
                </label>
                <input
                  id="pwr-thermal"
                  data-testid="power-thermal-mwh-input"
                  type="text"
                  value={pwrThermalMwh}
                  onChange={(e) => setPwrThermalMwh(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
                />
              </div>
              <button
                type="submit"
                data-testid="submit-power-gen-btn"
                disabled={props.busyAction !== null}
                className="rounded-md bg-brand-primary px-3 py-1.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
              >
                Record Generation
              </button>
            </form>

            <form onSubmit={handlePowerReservation} className="space-y-2.5">
              <h3 className="font-semibold uppercase text-ink-secondary">
                Reserve Capacity (MW / MWh)
              </h3>
              <div>
                <label
                  htmlFor="res-ref"
                  className="block font-medium text-ink-secondary"
                >
                  Reference Code
                </label>
                <input
                  id="res-ref"
                  data-testid="power-res-ref-input"
                  type="text"
                  value={resRefCode}
                  onChange={(e) => setResRefCode(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="res-mw"
                  className="block font-medium text-ink-secondary"
                >
                  Reserved Power (MW)
                </label>
                <input
                  id="res-mw"
                  data-testid="power-res-mw-input"
                  type="text"
                  value={resMw}
                  onChange={(e) => setResMw(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="res-mwh"
                  className="block font-medium text-ink-secondary"
                >
                  Reserved Energy (MWh, 4h window)
                </label>
                <input
                  id="res-mwh"
                  data-testid="power-res-mwh-input"
                  type="text"
                  value={resMwh}
                  onChange={(e) => setResMwh(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
                />
              </div>
              <button
                type="submit"
                data-testid="submit-power-res-btn"
                disabled={props.busyAction !== null}
                className="rounded-md bg-brand-primary px-3 py-1.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
              >
                Create Reservation
              </button>
            </form>
          </div>

          <div className="max-h-36 overflow-auto rounded border border-border">
            <table className="w-full text-left text-xs" data-testid="power-res-table">
              <thead className="bg-surface-muted text-ink-secondary">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Reference</th>
                  <th className="px-2 py-1.5 font-medium">MW</th>
                  <th className="px-2 py-1.5 font-medium">MWh</th>
                  <th className="px-2 py-1.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono">
                {props.powerReservations.map((r) => (
                  <tr key={r.id}>
                    <td className="px-2 py-1">{r.referenceCode}</td>
                    <td className="px-2 py-1 tabular-nums">{r.reservedMw}</td>
                    <td className="px-2 py-1 tabular-nums">{r.reservedMwh}</td>
                    <td className="px-2 py-1">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Asset Inspections */}
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4 lg:col-span-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-primary">
            Asset Inspections (Spec 03)
          </h2>

          <form onSubmit={handleRecordInspection} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="insp-asset"
                  className="block font-medium text-ink-secondary"
                >
                  Asset
                </label>
                <select
                  id="insp-asset"
                  value={selectedInspectionAssetId}
                  onChange={(e) => setInspAssetId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
                >
                  {props.assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="insp-rating"
                  className="block font-medium text-ink-secondary"
                >
                  Condition Rating
                </label>
                <select
                  id="insp-rating"
                  data-testid="inspection-rating-select"
                  value={inspRating}
                  onChange={(e) =>
                    setInspRating(
                      e.target.value as "GOOD" | "FAIR" | "POOR" | "CRITICAL"
                    )
                  }
                  className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
                >
                  <option value="GOOD">GOOD</option>
                  <option value="FAIR">FAIR</option>
                  <option value="POOR">POOR</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="insp-findings"
                className="block font-medium text-ink-secondary"
              >
                Inspection Findings
              </label>
              <input
                id="insp-findings"
                data-testid="inspection-findings-input"
                type="text"
                value={inspFindings}
                onChange={(e) => setInspFindings(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-ink-primary"
              />
            </div>

            <button
              type="submit"
              data-testid="submit-inspection-btn"
              disabled={props.busyAction !== null}
              className="rounded-md bg-brand-primary px-4 py-1.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
            >
              Record Inspection
            </button>
          </form>

          <div className="max-h-48 overflow-auto rounded border border-border">
            <table className="w-full text-left text-xs" data-testid="inspections-table">
              <thead className="bg-surface-muted text-ink-secondary">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Rating</th>
                  <th className="px-2 py-1.5 font-medium">Findings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {props.inspections.map((ins) => (
                  <tr key={ins.id}>
                    <td className="px-2 py-1 font-mono font-semibold">
                      {ins.rating}
                    </td>
                    <td className="px-2 py-1 text-ink-secondary">
                      {ins.findings}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}