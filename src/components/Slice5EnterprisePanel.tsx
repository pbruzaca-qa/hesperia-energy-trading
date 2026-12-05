"use client";

import { useState } from "react";

export type SupplierRow = {
  id: string;
  code: string;
  name: string;
  category: string;
  isActive: boolean;
  version: number;
};

export type SparePartRow = {
  id: string;
  code: string;
  name: string;
  unit: string;
  stockQuantity: string;
  minStockQuantity: string;
  unitCostMinor: number;
  currency: string;
  version: number;
};

export type PurchaseRequisitionRow = {
  id: string;
  prNumber: string;
  costCenterId: string;
  sparePartId: string;
  quantity: string;
  estimatedAmountMinor: number;
  currency: string;
  justification: string;
  status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "CONVERTED_TO_PO";
  requesterActorId: string;
  approverActorId: string | null;
  version: number;
};

export type PurchaseOrderRow = {
  id: string;
  poNumber: string;
  purchaseRequisitionId: string;
  supplierId: string;
  sparePartId: string;
  costCenterId: string;
  quoteReference: string;
  orderedQuantity: string;
  receivedQuantity: string;
  totalAmountMinor: number;
  currency: string;
  status: "OPEN" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
  version: number;
};

export type GoodsReceiptRow = {
  id: string;
  receiptNumber: string;
  purchaseOrderId: string;
  sparePartId: string;
  receivedQuantity: string;
  logisticsTrackingRef: string;
  logisticsStatus: "IN_TRANSIT" | "DELIVERED_TO_SITE" | "INSPECTED";
  simulatedAt: string;
};

export type RiskAssessmentRow = {
  id: string;
  facilityId: string;
  code: string;
  title: string;
  category: string;
  likelihoodScore: number;
  impactScore: number;
  riskScore: number;
  mitigationPlan: string;
  status: "OPEN" | "MITIGATING" | "CLOSED";
  version: number;
};

export type HseIncidentRow = {
  id: string;
  incidentNumber: string;
  facilityId: string;
  assetId: string | null;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  category: string;
  description: string;
  status: "REPORTED" | "INVESTIGATING" | "CLOSED";
  simulatedAt: string;
};

export type ComplianceObligationRow = {
  id: string;
  code: string;
  authority: string;
  title: string;
  dueAt: string;
  status: "COMPLIANT" | "DUE_SOON" | "OVERDUE" | "REMEDIATED";
  version: number;
};

export type DocumentRow = {
  id: string;
  docCode: string;
  title: string;
  domain: string;
  currentVersion: number;
  status: "ACTIVE" | "SUPERSEDED" | "ARCHIVED";
  version: number;
};

export type DocumentVersionRow = {
  id: string;
  documentId: string;
  versionNumber: number;
  contentSummary: string;
  checksumSha256: string;
  simulatedAt: string;
};

export type QaExecutionRow = {
  id: string;
  scenario: string;
  executionMode: string;
  step: string;
  outcome: string;
  defectType: string | null;
  severity: string | null;
  oracleResult: string | null;
  simulatedAt: string;
};

type BiReportOverview = {
  reportRef: string;
  simulatedAt: string;
  exploratoryModeEnabled: boolean;
  exploratorySeed: string | null;
  assets: {
    totalAssets: number;
    degradedOrOutCount: number;
    overlapSafeDowntimeHours30d: number;
    mtbf: { status: string; valueHours: number | null };
    mttr: { status: string; valueHours: number | null };
  };
  domains: {
    oilNominalBpd: number;
    oilAvailableBpd: number;
    oilRealizedBpd: number;
    oilTankPhysicalBbl: number;
    gasPhysicalSm3: number;
    powerAvailableMw: number;
    powerActiveReservedMw: number;
  };
  tradingAndFinance: {
    tradesCount: number;
    confirmedNotionalMinor: number;
    counterpartyExposureMinor: number;
    arInvoicedUsdMinor: number;
    apInvoicedUsdMinor: number;
    ledgerDebitMinor: number;
    ledgerCreditMinor: number;
    ledgerBalanced: boolean;
    budgetAllocatedMinor: number;
    budgetCommittedMinor: number;
    budgetActualMinor: number;
  };
  supplyChain: {
    sparePartsCount: number;
    lowStockPartsCount: number;
    openPoCount: number;
  };
  governanceAndQa: {
    openRisksCount: number;
    hseIncidentsCount: number;
    documentsCount: number;
    qaExecutionsCount: number;
    auditTotalCount: number;
    auditRejectedCount: number;
    auditQaFaultCount: number;
  };
};

type Slice5EnterprisePanelProps = {
  workspace: {
    id: string;
    simulatedNow: string;
    exploratoryModeEnabled: boolean;
    exploratorySeed: string | null;
    version: number;
  };
  facilities: Array<{ id: string; code: string }>;
  assets: Array<{ id: string; code: string }>;
  costCenters: Array<{ id: string; code: string; name: string }>;
  suppliers: SupplierRow[];
  spareParts: SparePartRow[];
  purchaseRequisitions: PurchaseRequisitionRow[];
  purchaseOrders: PurchaseOrderRow[];
  goodsReceipts: GoodsReceiptRow[];
  riskAssessments: RiskAssessmentRow[];
  hseIncidents: HseIncidentRow[];
  complianceObligations: ComplianceObligationRow[];
  documents: DocumentRow[];
  documentVersions: DocumentVersionRow[];
  qaExecutions: QaExecutionRow[];
  busyAction: string | null;
  onExecuteCommand: (params: {
    actionName: string;
    endpoint: string;
    method: "POST" | "PUT";
    body?: unknown;
    idempotencyKey?: string;
  }) => Promise<boolean>;
};

function fmtMinor(minor: number, currency = "USD"): string {
  const val = (minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currency} ${val}`;
}

export function Slice5EnterprisePanel(props: Slice5EnterprisePanelProps) {
  // Supply Chain states
  const [prCostCenterId, setPrCostCenterId] = useState("");
  const [prPartId, setPrPartId] = useState("");
  const [prQty, setPrQty] = useState("2.0000");
  const [prJustification, setPrJustification] = useState(
    "Replenish critical seal inventory for scheduled turnaround."
  );
  const [prRejectReason, setPrRejectReason] = useState(
    "Deferred pending quarterly spare-parts audit."
  );

  const [poSupplierId, setPoSupplierId] = useState("");
  const [poQuoteRef, setPoQuoteRef] = useState("QT-SUP-2026-01");
  const [poRecvQty, setPoRecvQty] = useState("2.0000");
  const [poTrackingRef, setPoTrackingRef] = useState("TRK-ATL-BASE-01");

  // Governance states
  const [riskCode, setRiskCode] = useState("RSK-NORTE-02");
  const [riskTitle, setRiskTitle] = useState(
    "Export Pump Cavitation During Peak Drawdown"
  );
  const [riskLikelihood, setRiskLikelihood] = useState("3");
  const [riskImpact, setRiskImpact] = useState("4");

  const [hseSeverity, setHseSeverity] = useState<
    "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"
  >("MEDIUM");
  const [hseDesc, setHseDesc] = useState(
    "Minor lube-oil mist observed near K-101 skid containment tray."
  );

  const [docSummary, setDocSummary] = useState(
    "SOP-K101 Rev 2: Added dual-check vibration verification prior to compressor restart."
  );

  // Exploratory & QA Executions & BI states
  const [expSeed, setExpSeed] = useState("HESPERIA-EXP-42");
  const [expStep, setExpStep] = useState("0");

  const [qaScenario, setQaScenario] = useState("E2E-SLICE5-VERIFICATION");
  const [qaMode, setQaMode] = useState("AUTOMATED_E2E");
  const [qaOutcome, setQaOutcome] = useState("PASSED");

  const [biLoading, setBiLoading] = useState(false);
  const [biReport, setBiReport] = useState<BiReportOverview | null>(null);
  const [biError, setBiError] = useState<string | null>(null);

  const activeCostCenter =
    props.costCenters.find((c) => c.id === prCostCenterId) ??
    props.costCenters[0] ??
    null;
  const activePart =
    props.spareParts.find((p) => p.id === prPartId) ??
    props.spareParts[0] ??
    null;
  const activeSupplier =
    props.suppliers.find((s) => s.id === poSupplierId) ??
    props.suppliers[0] ??
    null;
  const primaryFacility = props.facilities[0] ?? null;
  const primaryAsset = props.assets[0] ?? null;
  const primaryDoc = props.documents[0] ?? null;

  async function handleCreatePr(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCostCenter || !activePart) return;
    await props.onExecuteCommand({
      actionName: "Create Purchase Requisition",
      endpoint: "/api/v1/supply-chain/requisitions",
      method: "POST",
      body: {
        costCenterId: activeCostCenter.id,
        sparePartId: activePart.id,
        quantity: prQty,
        justification: prJustification,
      },
      idempotencyKey: `pr-create-${Date.now()}`,
    });
  }

  async function handleReviewPr(
    pr: PurchaseRequisitionRow,
    decision: "APPROVE" | "REJECT"
  ) {
    await props.onExecuteCommand({
      actionName: `Purchase Requisition ${decision}`,
      endpoint: `/api/v1/supply-chain/requisitions/${pr.id}/review`,
      method: "POST",
      body: {
        decision,
        expectedVersion: pr.version,
        ...(decision === "REJECT" ? { rejectionReason: prRejectReason } : {}),
      },
      idempotencyKey: `pr-rev-${pr.id}-${decision}-${pr.version}`,
    });
  }

  async function handleCreatePo(pr: PurchaseRequisitionRow) {
    if (!activeSupplier) return;
    await props.onExecuteCommand({
      actionName: "Issue Purchase Order",
      endpoint: "/api/v1/supply-chain/purchase-orders",
      method: "POST",
      body: {
        purchaseRequisitionId: pr.id,
        supplierId: activeSupplier.id,
        quoteReference: poQuoteRef,
        expectedPrVersion: pr.version,
      },
      idempotencyKey: `po-create-${pr.id}-${pr.version}`,
    });
  }

  async function handleReceivePo(po: PurchaseOrderRow) {
    await props.onExecuteCommand({
      actionName: "Receive Purchase Order Goods",
      endpoint: `/api/v1/supply-chain/purchase-orders/${po.id}/receive`,
      method: "POST",
      body: {
        receivedQuantity: poRecvQty,
        logisticsTrackingRef: poTrackingRef,
        logisticsStatus: "DELIVERED_TO_SITE",
        expectedVersion: po.version,
      },
      idempotencyKey: `po-recv-${po.id}-${po.version}`,
    });
  }

  async function handleCreateRisk(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryFacility) return;
    await props.onExecuteCommand({
      actionName: "Register Risk Assessment",
      endpoint: "/api/v1/governance/records",
      method: "POST",
      body: {
        recordKind: "RISK",
        facilityId: primaryFacility.id,
        code: riskCode,
        title: riskTitle,
        category: "PROCESS_SAFETY",
        likelihoodScore: Number(riskLikelihood),
        impactScore: Number(riskImpact),
        mitigationPlan: "Scheduled ultrasonic and NPSH verification.",
      },
      idempotencyKey: `risk-${Date.now()}`,
    });
  }

  async function handleCreateHse(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryFacility) return;
    await props.onExecuteCommand({
      actionName: "Report HSE Incident",
      endpoint: "/api/v1/governance/records",
      method: "POST",
      body: {
        recordKind: "HSE",
        facilityId: primaryFacility.id,
        assetId: primaryAsset?.id ?? null,
        severity: hseSeverity,
        category: "CONTAINMENT_OBSERVATION",
        description: hseDesc,
      },
      idempotencyKey: `hse-${Date.now()}`,
    });
  }

  async function handleAddDocVersion(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryDoc) return;
    await props.onExecuteCommand({
      actionName: "Publish Document Version",
      endpoint: "/api/v1/governance/records",
      method: "POST",
      body: {
        recordKind: "DOCUMENT_VERSION",
        documentId: primaryDoc.id,
        contentSummary: docSummary,
        expectedVersion: primaryDoc.version,
      },
      idempotencyKey: `doc-ver-${primaryDoc.id}-${primaryDoc.version}`,
    });
  }

  async function handleTriggerExploratory(e: React.FormEvent) {
    e.preventDefault();
    await props.onExecuteCommand({
      actionName: "Trigger Seeded Exploratory Anomaly",
      endpoint: "/api/v1/exploratory/trigger",
      method: "POST",
      body: {
        seed: expSeed,
        stepIndex: Number(expStep) || 0,
      },
      idempotencyKey: `exp-${expSeed}-${expStep}-${Date.now()}`,
    });
  }

  async function handleRecordQaExec(e: React.FormEvent) {
    e.preventDefault();
    await props.onExecuteCommand({
      actionName: "Record QA Execution",
      endpoint: "/api/v1/qa-executions",
      method: "POST",
      body: {
        scenario: qaScenario,
        executionMode: qaMode,
        step: "WORKBENCH_EXECUTION",
        outcome: qaOutcome,
        oracleResult: "Verified against workspace database state.",
      },
      idempotencyKey: `qa-exec-${Date.now()}`,
    });
  }

  async function handleLoadBiReport() {
    setBiLoading(true);
    setBiError(null);
    try {
      const res = await fetch("/api/v1/reports/overview", {
        cache: "no-store",
      });
      const payload = (await res.json()) as {
        data?: BiReportOverview;
        error?: { code: string; message: string };
      };
      if (res.ok && payload.data) {
        setBiReport(payload.data);
      } else {
        setBiError(
          payload.error
            ? `HTTP ${res.status} (${payload.error.code}): ${payload.error.message}`
            : `HTTP ${res.status}: Failed to load BI report.`
        );
      }
    } catch {
      setBiError("Network error while fetching /api/v1/reports/overview.");
    } finally {
      setBiLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Supply Chain, Procurement & Logistics */}
      <section className="rounded-lg border border-border bg-surface p-5 space-y-5">
        <div className="border-b border-border pb-4">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-primary">
            Stage 8 — Vertical Slice 5: Supply Chain, Inventory &amp; Logistics
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            Critical spare-parts inventory, PR -&gt; SoD approval -&gt; PO
            budget commitment -&gt; physical receipt &amp; logistics tracking.
          </p>
        </div>

        {/* Spare Parts Table */}
        <div className="overflow-x-auto rounded border border-border">
          <table
            className="w-full text-left text-xs"
            data-testid="spare-parts-table"
          >
            <thead className="bg-surface-muted text-ink-secondary">
              <tr>
                <th className="px-3 py-2 font-medium">Part</th>
                <th className="px-3 py-2 font-medium">Stock</th>
                <th className="px-3 py-2 font-medium">Min Stock</th>
                <th className="px-3 py-2 font-medium">Unit Cost</th>
                <th className="px-3 py-2 font-medium">Alert</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono">
              {props.spareParts.map((part) => {
                const isLow =
                  Number(part.stockQuantity) <= Number(part.minStockQuantity);
                return (
                  <tr key={part.id}>
                    <td className="px-3 py-2 text-ink-primary">
                      {part.code} · {part.name}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {part.stockQuantity} {part.unit}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {part.minStockQuantity} {part.unit}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {fmtMinor(part.unitCostMinor, part.currency)}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
                          isLow
                            ? "border-semantic-danger/30 bg-red-50 text-semantic-danger"
                            : "border-semantic-ok/30 bg-emerald-50 text-semantic-ok"
                        }`}
                      >
                        {isLow ? "LOW_STOCK" : "OK"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Create PR Form */}
        <form
          onSubmit={handleCreatePr}
          className="grid grid-cols-1 gap-3 rounded border border-border bg-surface-muted/40 p-4 md:grid-cols-12 text-xs"
        >
          <div className="md:col-span-3">
            <label
              htmlFor="pr-cc-select"
              className="block font-medium text-ink-secondary"
            >
              Cost Center
            </label>
            <select
              id="pr-cc-select"
              value={activeCostCenter?.id ?? ""}
              onChange={(e) => setPrCostCenterId(e.target.value)}
              className="mt-1 w-full rounded border border-border bg-surface px-2 py-1.5 font-mono text-ink-primary"
            >
              {props.costCenters.map((cc) => (
                <option key={cc.id} value={cc.id}>
                  {cc.code}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label
              htmlFor="pr-part-select"
              className="block font-medium text-ink-secondary"
            >
              Spare Part
            </label>
            <select
              id="pr-part-select"
              data-testid="pr-part-select"
              value={activePart?.id ?? ""}
              onChange={(e) => setPrPartId(e.target.value)}
              className="mt-1 w-full rounded border border-border bg-surface px-2 py-1.5 font-mono text-ink-primary"
            >
              {props.spareParts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label
              htmlFor="pr-qty-input"
              className="block font-medium text-ink-secondary"
            >
              Qty
            </label>
            <input
              id="pr-qty-input"
              data-testid="pr-qty-input"
              type="text"
              value={prQty}
              onChange={(e) => setPrQty(e.target.value)}
              className="mt-1 w-full rounded border border-border bg-surface px-2 py-1.5 font-mono tabular-nums text-ink-primary"
            />
          </div>
          <div className="md:col-span-4 flex items-end gap-2">
            <div className="flex-1">
              <label
                htmlFor="pr-just-input"
                className="block font-medium text-ink-secondary"
              >
                Justification
              </label>
              <input
                id="pr-just-input"
                type="text"
                value={prJustification}
                onChange={(e) => setPrJustification(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-surface px-2 py-1.5 text-ink-primary"
              />
            </div>
            <button
              type="submit"
              data-testid="create-pr-btn"
              disabled={props.busyAction !== null}
              className="rounded bg-brand-primary px-3 py-1.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
            >
              Create PR
            </button>
          </div>
        </form>

        {/* PR & PO Controls */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold uppercase text-ink-secondary">
                Purchase Requisitions (SoD)
              </h3>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="po-supplier-select"
                  className="text-ink-secondary"
                >
                  Supplier:
                </label>
                <select
                  id="po-supplier-select"
                  value={activeSupplier?.id ?? ""}
                  onChange={(e) => setPoSupplierId(e.target.value)}
                  className="rounded border border-border bg-surface px-2 py-1 font-mono text-ink-primary"
                >
                  {props.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Quote reference"
                  type="text"
                  value={poQuoteRef}
                  onChange={(e) => setPoQuoteRef(e.target.value)}
                  className="w-28 rounded border border-border bg-surface px-2 py-1 font-mono text-ink-primary"
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded border border-border">
              <table className="w-full text-left" data-testid="pr-table">
                <thead className="bg-surface-muted text-ink-secondary">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">PR</th>
                    <th className="px-2 py-1.5 font-medium">Est.</th>
                    <th className="px-2 py-1.5 font-medium">Status</th>
                    <th className="px-2 py-1.5 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono">
                  {props.purchaseRequisitions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-2 py-3 text-center text-ink-muted"
                      >
                        No purchase requisitions yet.
                      </td>
                    </tr>
                  ) : (
                    props.purchaseRequisitions.map((pr) => (
                      <tr key={pr.id}>
                        <td className="px-2 py-1.5">{pr.prNumber}</td>
                        <td className="px-2 py-1.5 tabular-nums">
                          {fmtMinor(pr.estimatedAmountMinor, pr.currency)}
                        </td>
                        <td className="px-2 py-1.5 font-semibold">
                          {pr.status}
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="flex flex-wrap gap-1">
                            {pr.status === "PENDING_APPROVAL" ? (
                              <>
                                <button
                                  type="button"
                                  data-testid="pr-approve-btn"
                                  onClick={() =>
                                    handleReviewPr(pr, "APPROVE")
                                  }
                                  disabled={props.busyAction !== null}
                                  className="rounded border border-semantic-ok/40 bg-emerald-50 px-2 py-0.5 text-semantic-ok hover:bg-emerald-100 disabled:opacity-50"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReviewPr(pr, "REJECT")}
                                  disabled={props.busyAction !== null}
                                  className="rounded border border-semantic-danger/40 bg-red-50 px-2 py-0.5 text-semantic-danger hover:bg-red-100 disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              </>
                            ) : null}
                            {pr.status === "APPROVED" ? (
                              <button
                                type="button"
                                data-testid="create-po-btn"
                                onClick={() => handleCreatePo(pr)}
                                disabled={props.busyAction !== null}
                                className="rounded bg-brand-primary px-2 py-0.5 text-white hover:bg-brand-hover disabled:opacity-50"
                              >
                                Issue PO
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <input
              aria-label="PR rejection reason"
              type="text"
              value={prRejectReason}
              onChange={(e) => setPrRejectReason(e.target.value)}
              className="w-full rounded border border-border bg-surface px-2 py-1 text-[11px] text-ink-secondary"
              placeholder="PR rejection reason (if rejecting)"
            />
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold uppercase text-ink-secondary">
                Purchase Orders &amp; Goods Receipts
              </h3>
              <div className="flex items-center gap-2 font-mono">
                <input
                  aria-label="Receive quantity"
                  data-testid="po-receive-qty-input"
                  type="text"
                  value={poRecvQty}
                  onChange={(e) => setPoRecvQty(e.target.value)}
                  className="w-20 rounded border border-border bg-surface px-2 py-1 text-ink-primary"
                />
                <input
                  aria-label="Logistics tracking reference"
                  type="text"
                  value={poTrackingRef}
                  onChange={(e) => setPoTrackingRef(e.target.value)}
                  className="w-32 rounded border border-border bg-surface px-2 py-1 text-ink-primary"
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded border border-border">
              <table className="w-full text-left" data-testid="po-table">
                <thead className="bg-surface-muted text-ink-secondary">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">PO</th>
                    <th className="px-2 py-1.5 font-medium">Recv / Ord</th>
                    <th className="px-2 py-1.5 font-medium">Status</th>
                    <th className="px-2 py-1.5 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono">
                  {props.purchaseOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-2 py-3 text-center text-ink-muted"
                      >
                        No purchase orders issued yet.
                      </td>
                    </tr>
                  ) : (
                    props.purchaseOrders.map((po) => (
                      <tr key={po.id}>
                        <td className="px-2 py-1.5">{po.poNumber}</td>
                        <td className="px-2 py-1.5 tabular-nums">
                          {po.receivedQuantity} / {po.orderedQuantity}
                        </td>
                        <td className="px-2 py-1.5 font-semibold">
                          {po.status}
                        </td>
                        <td className="px-2 py-1.5">
                          {po.status === "OPEN" ||
                          po.status === "PARTIALLY_RECEIVED" ? (
                            <button
                              type="button"
                              data-testid="po-receive-btn"
                              onClick={() => handleReceivePo(po)}
                              disabled={props.busyAction !== null}
                              className="rounded border border-semantic-ok/40 bg-emerald-50 px-2 py-0.5 text-semantic-ok hover:bg-emerald-100 disabled:opacity-50"
                            >
                              Receive
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {props.goodsReceipts.length > 0 ? (
              <p className="font-mono text-[11px] text-ink-muted">
                Latest Receipt: {props.goodsReceipts[0]?.receiptNumber} (
                {props.goodsReceipts[0]?.logisticsTrackingRef} ·{" "}
                {props.goodsReceipts[0]?.logisticsStatus})
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {/* Governance: Risk, HSE, Compliance & Document Versioning */}
      <section className="rounded-lg border border-border bg-surface p-5 space-y-4">
        <div className="border-b border-border pb-3">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-primary">
            Governance — Risk, HSE, Compliance &amp; Versioned Documents
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
          <form
            onSubmit={handleCreateRisk}
            className="rounded border border-border p-3 space-y-2"
          >
            <h3 className="font-semibold uppercase text-ink-secondary">
              Risk Matrix (1–5)
            </h3>
            <input
              aria-label="Risk code"
              data-testid="risk-code-input"
              type="text"
              value={riskCode}
              onChange={(e) => setRiskCode(e.target.value)}
              className="w-full rounded border border-border bg-surface px-2 py-1 font-mono"
            />
            <input
              aria-label="Risk title"
              type="text"
              value={riskTitle}
              onChange={(e) => setRiskTitle(e.target.value)}
              className="w-full rounded border border-border bg-surface px-2 py-1"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Likelihood score"
                value={riskLikelihood}
                onChange={(e) => setRiskLikelihood(e.target.value)}
                className="rounded border border-border bg-surface px-2 py-1 font-mono"
              >
                <option value="1">L=1</option>
                <option value="2">L=2</option>
                <option value="3">L=3</option>
                <option value="4">L=4</option>
                <option value="5">L=5</option>
              </select>
              <select
                aria-label="Impact score"
                value={riskImpact}
                onChange={(e) => setRiskImpact(e.target.value)}
                className="rounded border border-border bg-surface px-2 py-1 font-mono"
              >
                <option value="1">I=1</option>
                <option value="2">I=2</option>
                <option value="3">I=3</option>
                <option value="4">I=4</option>
                <option value="5">I=5</option>
              </select>
            </div>
            <button
              type="submit"
              data-testid="create-risk-btn"
              disabled={props.busyAction !== null}
              className="rounded bg-brand-primary px-3 py-1 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
            >
              Add Risk
            </button>
          </form>

          <form
            onSubmit={handleCreateHse}
            className="rounded border border-border p-3 space-y-2"
          >
            <h3 className="font-semibold uppercase text-ink-secondary">
              HSE Incident Reporting
            </h3>
            <select
              aria-label="HSE severity"
              value={hseSeverity}
              onChange={(e) =>
                setHseSeverity(
                  e.target.value as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"
                )
              }
              className="w-full rounded border border-border bg-surface px-2 py-1 font-mono"
            >
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
            <input
              aria-label="HSE description"
              data-testid="hse-desc-input"
              type="text"
              value={hseDesc}
              onChange={(e) => setHseDesc(e.target.value)}
              className="w-full rounded border border-border bg-surface px-2 py-1"
            />
            <button
              type="submit"
              data-testid="create-hse-btn"
              disabled={props.busyAction !== null}
              className="rounded bg-brand-primary px-3 py-1 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
            >
              Report HSE
            </button>
          </form>

          <form
            onSubmit={handleAddDocVersion}
            className="rounded border border-border p-3 space-y-2"
          >
            <h3 className="font-semibold uppercase text-ink-secondary">
              Document Control ({primaryDoc?.docCode ?? "DOC"} · v
              {primaryDoc?.currentVersion ?? 1})
            </h3>
            <input
              aria-label="Document version summary"
              data-testid="doc-summary-input"
              type="text"
              value={docSummary}
              onChange={(e) => setDocSummary(e.target.value)}
              className="w-full rounded border border-border bg-surface px-2 py-1"
            />
            <button
              type="submit"
              data-testid="create-doc-version-btn"
              disabled={props.busyAction !== null}
              className="rounded bg-brand-primary px-3 py-1 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
            >
              Publish Next Version
            </button>
            <div
              className="font-mono text-[11px] text-ink-muted"
              data-testid="documents-table"
            >
              {props.documents.map((d) => (
                <div key={d.id}>
                  {d.docCode} v{d.currentVersion} ({d.status})
                </div>
              ))}
              {props.documentVersions[0] ? (
                <div>
                  SHA256: {props.documentVersions[0].checksumSha256.slice(0, 16)}
                  …
                </div>
              ) : null}
            </div>
          </form>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs font-mono">
          <div className="rounded border border-border p-2.5">
            <span className="font-semibold text-ink-secondary">
              Risks ({props.riskAssessments.length}):
            </span>{" "}
            {props.riskAssessments
              .slice(0, 2)
              .map((r) => `${r.code}[${r.riskScore}]`)
              .join(", ")}
          </div>
          <div className="rounded border border-border p-2.5">
            <span className="font-semibold text-ink-secondary">
              HSE ({props.hseIncidents.length}):
            </span>{" "}
            {props.hseIncidents[0]?.incidentNumber ?? "None"}
          </div>
          <div className="rounded border border-border p-2.5">
            <span className="font-semibold text-ink-secondary">
              Compliance:
            </span>{" "}
            {props.complianceObligations
              .map((c) => `${c.code}:${c.status}`)
              .join(", ")}
          </div>
        </div>
      </section>

      {/* Exploratory Mode, QA Executions & Real-Data Reporting/BI */}
      <section className="rounded-lg border border-border bg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-primary">
              Exploratory Mode (Seeded), QA Executions &amp; Real-Data BI
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Exploratory Mode:{" "}
              <span
                className="font-mono font-semibold text-ink-primary"
                data-testid="exploratory-status-label"
              >
                {props.workspace.exploratoryModeEnabled
                  ? `ENABLED (seed=${props.workspace.exploratorySeed})`
                  : "DISABLED"}
              </span>
            </p>
          </div>
          <button
            type="button"
            data-testid="refresh-bi-btn"
            onClick={handleLoadBiReport}
            disabled={biLoading}
            className="rounded-md bg-brand-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {biLoading ? "Aggregating..." : "Refresh BI Overview"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
          <form
            onSubmit={handleTriggerExploratory}
            className="rounded border border-border p-3 space-y-2"
          >
            <h3 className="font-semibold uppercase text-ink-secondary">
              Trigger Reproducible Exploratory Anomaly (Admin)
            </h3>
            <div className="grid grid-cols-2 gap-2 font-mono">
              <input
                aria-label="Exploratory seed"
                data-testid="exploratory-seed-input"
                type="text"
                value={expSeed}
                onChange={(e) => setExpSeed(e.target.value)}
                className="rounded border border-border bg-surface px-2 py-1"
              />
              <input
                aria-label="Exploratory step index"
                data-testid="exploratory-step-input"
                type="number"
                min={0}
                value={expStep}
                onChange={(e) => setExpStep(e.target.value)}
                className="rounded border border-border bg-surface px-2 py-1"
              />
            </div>
            <button
              type="submit"
              data-testid="trigger-exploratory-btn"
              disabled={props.busyAction !== null}
              className="rounded bg-brand-primary px-3 py-1 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
            >
              Run Exploratory Step
            </button>
          </form>

          <form
            onSubmit={handleRecordQaExec}
            className="rounded border border-border p-3 space-y-2"
          >
            <h3 className="font-semibold uppercase text-ink-secondary">
              Record QA Execution Evidence
            </h3>
            <div className="grid grid-cols-3 gap-2 font-mono">
              <input
                aria-label="QA scenario"
                data-testid="qa-exec-scenario-input"
                type="text"
                value={qaScenario}
                onChange={(e) => setQaScenario(e.target.value)}
                className="col-span-2 rounded border border-border bg-surface px-2 py-1"
              />
              <select
                aria-label="QA outcome"
                value={qaOutcome}
                onChange={(e) => setQaOutcome(e.target.value)}
                className="rounded border border-border bg-surface px-2 py-1"
              >
                <option value="PASSED">PASSED</option>
                <option value="FAILED">FAILED</option>
                <option value="EXECUTED">EXECUTED</option>
              </select>
            </div>
            <input
              aria-label="QA mode"
              type="text"
              value={qaMode}
              onChange={(e) => setQaMode(e.target.value)}
              className="w-full rounded border border-border bg-surface px-2 py-1 font-mono"
            />
            <button
              type="submit"
              data-testid="record-qa-exec-btn"
              disabled={props.busyAction !== null}
              className="rounded border border-border bg-surface-muted px-3 py-1 font-medium text-ink-primary hover:bg-border/40 disabled:opacity-50"
            >
              Log QA Execution
            </button>
          </form>
        </div>

        <div className="max-h-32 overflow-auto rounded border border-border">
          <table
            className="w-full text-left text-xs"
            data-testid="qa-executions-table"
          >
            <thead className="bg-surface-muted text-ink-secondary">
              <tr>
                <th className="px-2 py-1.5 font-medium">Scenario</th>
                <th className="px-2 py-1.5 font-medium">Mode</th>
                <th className="px-2 py-1.5 font-medium">Outcome</th>
                <th className="px-2 py-1.5 font-medium">Oracle Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono">
              {props.qaExecutions.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-2 py-2 text-center text-ink-muted"
                  >
                    No QA executions logged yet.
                  </td>
                </tr>
              ) : (
                props.qaExecutions.map((q) => (
                  <tr key={q.id}>
                    <td className="px-2 py-1">{q.scenario}</td>
                    <td className="px-2 py-1">{q.executionMode}</td>
                    <td className="px-2 py-1 font-semibold">{q.outcome}</td>
                    <td className="px-2 py-1 text-ink-secondary">
                      {q.oracleResult ?? "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {biError ? (
          <p
            role="alert"
            className="rounded border border-semantic-danger/30 bg-red-50 px-3 py-2 text-xs text-semantic-danger"
          >
            {biError}
          </p>
        ) : null}

        {biReport ? (
          <div
            data-testid="bi-report-panel"
            className="rounded border border-border bg-surface-muted/40 p-4 text-xs space-y-2 font-mono"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink-primary">
                Report: {biReport.reportRef}
              </span>
              <span className="text-ink-secondary">
                Ledger:{" "}
                {biReport.tradingAndFinance.ledgerBalanced
                  ? "BALANCED"
                  : "UNBALANCED"}{" "}
                ({fmtMinor(biReport.tradingAndFinance.ledgerDebitMinor)})
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4 text-ink-secondary">
              <div>
                MTBF: {biReport.assets.mtbf.valueHours ?? biReport.assets.mtbf.status}
              </div>
              <div>
                MTTR: {biReport.assets.mttr.valueHours ?? biReport.assets.mttr.status}
              </div>
              <div>
                Low-Stock Spares: {biReport.supplyChain.lowStockPartsCount}
              </div>
              <div>
                Audit Total / Rejected:{" "}
                {biReport.governanceAndQa.auditTotalCount} /{" "}
                {biReport.governanceAndQa.auditRejectedCount}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}