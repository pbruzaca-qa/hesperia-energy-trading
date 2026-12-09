"use client";

import { useEffect, useState } from "react";

export type StudyHubSectionId = "01" | "02" | "03" | "04" | "05" | "06" | "07";

type QaStudyHubProps = {
  isOpen: boolean;
  activeSection: StudyHubSectionId;
  onSelectSection: (section: StudyHubSectionId) => void;
  onClose: () => void;
};

const STUDY_HUB_SECTIONS: ReadonlyArray<{
  id: StudyHubSectionId;
  code: string;
  label: string;
  subtitle: string;
}> = [
  {
    id: "01",
    code: "01",
    label: "About & How to Use",
    subtitle: "Simulated enterprise boundaries & sandbox workflow",
  },
  {
    id: "02",
    code: "02",
    label: "Business Rules",
    subtitle: "Verified domain rules, actors, exceptions & consequences",
  },
  {
    id: "03",
    code: "03",
    label: "Study Tracks",
    subtitle: "Structured QA learning tracks across Vertical Slices 1–5",
  },
  {
    id: "04",
    code: "04",
    label: "QA Guide",
    subtitle: "Practical drills for validation, RBAC/SoD, concurrency & Chaos Monkey",
  },
  {
    id: "05",
    code: "05",
    label: "QA Board",
    subtitle: "Verifiable acceptance stories linked to processes & inspections",
  },
  {
    id: "06",
    code: "06",
    label: "Design Specs",
    subtitle: "Light Precision visual tokens, hierarchy & alert separation",
  },
  {
    id: "07",
    code: "07",
    label: "Lab Comms",
    subtitle: "Contextual laboratory notes & baseline test references",
  },
];

const BUSINESS_RULES = [
  {
    domain: "Operations & Assets — Telemetry & SCADA 4-State Alarms",
    purpose:
      "Ingest equipment readings with explicit quality states and drive a deterministic 4-state SCADA alarm lifecycle (ACTIVE_UNACK, ACTIVE_ACK, RTN_UNACK, NORMAL).",
    conditions:
      "Unit must match point unit (mm/s). ABSENT and INVALID readings must carry null and skip limit checks; DEGRADED readings require a decimal number and also skip limit checks. NORMAL/ABNORMAL values outside [0.500000, 4.500000] mm/s open or reactivate an alarm (CRITICAL if >= 7.500000, else HIGH). Alarms can only be cleared from RTN_UNACK.",
    actors:
      "ACT-OPS-01 (Danae Seriphos): telemetry:write, alarm:acknowledge, alarm:clear.",
    exceptions:
      "403 FORBIDDEN_RBAC; 404 NOT_FOUND; 422 VALIDATION_ERROR; 409 VERSION_CONFLICT or STATE_CONFLICT.",
    consequences:
      "Persists telemetry_readings, updates/creates alarms, appends alarm_events history, and writes audit_logs.",
  },
  {
    domain: "Asset Management — Work Orders, SoD & Causal Capacity",
    purpose:
      "Control corrective and preventive maintenance under Separation of Duties (SoD) and propagate active outages causally to asset availability and Oil/Power units.",
    conditions:
      "capacityImpactPct must be 0–100%. Approver cannot equal requester (chk_wo_sod_approver) and must satisfy maxCriticalityLevel (OPS=2, MAINT=4, ADMIN=4). Lifecycle: PENDING_APPROVAL -> APPROVED -> IN_EXECUTION -> COMPLETED (or REJECTED with reason >= 3 chars).",
    actors:
      "ACT-OPS-01 creates (work_order:create); ACT-MNT-01 (Wei Zhang) approves, rejects, executes, completes.",
    exceptions:
      "403 SOD_VIOLATION, 403 APPROVAL_LIMIT_EXCEEDED, 403 FORBIDDEN_RBAC, 409 VERSION_CONFLICT/STATE_CONFLICT, 422 VALIDATION_ERROR.",
    consequences:
      "Execution opens an asset_availability_events record (UNPLANNED/PLANNED) and recalculates overlap-safe capacity, lowering Oil availableCapacityBpd and Power availableCapacityMw. Completion closes the event and restores capacity.",
  },
  {
    domain: "Oil, Gas & Power — Industrial Units, Physics & Simulated Clock",
    purpose:
      "Enforce Specification 15/17 physical conversions and Specification 14 explicit simulated time progression.",
    conditions:
      "Oil converts m3 (1 bbl = 0.158987294928 m3), computes thermal VCF for 15 °C and 60 °F (-20 to 120 °C, API 0–100), and blocks deliveries violating stock/reserved volume or receipts exceeding capacity. Gas requires positive Sm3, CH4 > 0, composition sum in 99.5%–100.5%, and batch PCS/HHV (1 MMBtu = 1055.05585262 MJ). Power blocks OUT_OF_SERVICE assets, bounds hours and output to availableCapacityMw * hours, limits thermal efficiency to thermal units, and checks concurrent MW overlap in reservations. Clock advances strictly forward.",
    actors:
      "ACT-OPS-01 (oil:write, gas:write, power:write, inspection:write); ACT-MNT-01 (inspection:write); ACT-ADM-01 (Sofia Alencar, time:advance).",
    exceptions:
      "403 FORBIDDEN_RBAC, 409 VERSION_CONFLICT/STATE_CONFLICT, 422 VALIDATION_ERROR.",
    consequences:
      "Updates tank/stream/unit versions atomically; clock advance processes due PREVENTIVE_PLAN_DUE events into PREVENTIVE work orders.",
  },
  {
    domain: "Energy Trading — Pricing, Credit Limits & Concurrent Allocation",
    purpose:
      "Execute simulated physical trades with contract pricing models, credit exposure gates, SoD, and row-locked allocation.",
    conditions:
      "Contract and counterparty must be ACTIVE; delivery window inside [validFrom, validTo]; quantity in (0, contractedQuantity]; pricing in integer minor units (FIXED, FLOATING, or HYBRID = 50% fixed + 50% index + spread); creditExposureMinor + notionalMinor <= creditLimitMinor. Approval enforces SoD and approvalLimitMinor (ADMIN = 10,000,000 minor USD). Allocation locks rows via SELECT ... FOR UPDATE.",
    actors:
      "ACT-OPS-01 creates trades & allocates schedules; ACT-ADM-01 quotes indices, reviews trades & settles physical deliveries.",
    exceptions:
      "403 SOD_VIOLATION, 403 APPROVAL_LIMIT_EXCEEDED, 403 FORBIDDEN_RBAC, 409 STATE_CONFLICT/VERSION_CONFLICT, 422 VALIDATION_ERROR.",
    consequences:
      "Approval increments creditExposureMinor; allocation reserves stock or MW; delivery tracks DELIVERED vs PARTIAL_DEVIATION and posts physical movement or releases power reservation.",
  },
  {
    domain: "Finance & Billing — Settlement, FX Invoices, Payments & Ledger",
    purpose:
      "Separate settlement, invoicing, payment posting and balanced double-entry accounting using BIGINT minor units and ISO 4217 codes (USD, EUR, GBP, BRL, JPY).",
    conditions:
      "Only DELIVERED or PARTIAL_DEVIATION schedules with deliveredQuantity > 0 can be settled (one active settlement per schedule). Invoices preserve originalCurrency, originalAmountMinor and fxRateApplied while reporting in USD (HALF_UP). Issue enforces SoD, approval limits and AP expense budgets. Payments must be in (0, open balance]. Every journal entry enforces sum(debitMinor) === sum(creditMinor) > 0.",
    actors:
      "ACT-OPS-01 settles & drafts invoices; ACT-ADM-01 issues invoices & posts payments; ACT-AUD-01 (Kauã Guarani) holds ledger:read.",
    exceptions:
      "403 SOD_VIOLATION, 403 APPROVAL_LIMIT_EXCEEDED, 403 FORBIDDEN_RBAC, 409 STATE_CONFLICT/VERSION_CONFLICT, 422 VALIDATION_ERROR.",
    consequences:
      "Issuing AR/AP posts balanced 1100/4000 or 5000/2100 entries; payments advance ISSUED -> PARTIALLY_PAID -> PAID, release AR exposure and post 1010/1100 or 2100/1010 entries.",
  },
  {
    domain: "Enterprise, Supply Chain, Governance & Protected Reset",
    purpose:
      "Control critical spares procurement with budget commitments, risk/HSE/versioned documents, seeded exploratory anomalies, and protected baseline resets.",
    conditions:
      "PR approval enforces SoD and approvalLimitMinor; PO issuance commits remaining EXPENSE budget; goods receipt (> 0 and <= remaining PO) updates stockQuantity and moves budget committedMinor -> actualMinor. Risk scores enforce 1–5 integers (L * I). Documents store immutable SHA-256 checksums. Reset requires ACT-ADM-01 (workspace:reset).",
    actors:
      "ACT-OPS-01 (PR create, receive, governance); ACT-MNT-01 (PR approve, PO create); ACT-ADM-01 (exploratory, QA Lab, reset); ACT-AUD-01 (audit:read, ledger:read, qa_exec:write, reports:read).",
    exceptions:
      "403 FORBIDDEN_RBAC/SOD_VIOLATION/APPROVAL_LIMIT_EXCEEDED, 409 VERSION_CONFLICT/STATE_CONFLICT/IDEMPOTENCY_CONFLICT, 422 VALIDATION_ERROR.",
    consequences:
      "Rejected/failed attempts persist to audit_logs outside rolled-back transactions; reset increments resetEpoch while preserving prior audit_logs.",
  },
];

const STUDY_TRACKS: ReadonlyArray<{
  id: string;
  title: string;
  focus: string;
  steps: ReadonlyArray<{ id: string; title: string; detail: string }>;
}> = [
  {
    id: "TRACK 01",
    title: "Manual & Boundary QA (Operations, Oil, Gas & Power)",
    focus: "Telemetry guards, 4-state SCADA alarms, SoD & unit conversions",
    steps: [
      {
        id: "t1-s1",
        title: "Telemetry quality & null guard (Operations & Assets)",
        detail:
          "Submit ABSENT/INVALID (null) and verify no alarm triggers; then submit 8.200000 mm/s ABNORMAL to activate CRITICAL ACTIVE_UNACK.",
      },
      {
        id: "t1-s2",
        title: "Work Order SoD & causal capacity drop",
        detail:
          "Create 36.5500% WO as ACT-OPS-01, test self-approval (403 SOD_VIOLATION), switch to ACT-MNT-01 (Wei Zhang), approve & execute -> OPU-NORTE-01 Available drops to 31,725.0000 bpd.",
      },
      {
        id: "t1-s3",
        title: "Thermal Oil VCF, Gas PCS & Simulated Clock (Oil, Gas & Power)",
        detail:
          "Record 25 °C oil receipt in TNK-NORTE-01, 10,000 Sm3 gas movement in GAS-NORTE-01 (check MMBtu), and advance clock +15d as ACT-ADM-01 -> [PM PM-COMP01-90D].",
      },
    ],
  },
  {
    id: "TRACK 02",
    title: "Commercial, Concurrency & Double-Entry Finance QA",
    focus: "Credit limits, row locking, FX conversion & balanced ledger",
    steps: [
      {
        id: "t2-s1",
        title: "Trade SoD, exposure & partial delivery (Energy Trading)",
        detail:
          "Create 500 bbl trade on CTR-OIL-SELL-01 as ACT-OPS-01, verify 403 self-approval, approve as ACT-ADM-01 (exposure USD 38,250.00), allocate as ACT-OPS-01, deliver 450 bbl as ACT-ADM-01 -> PARTIAL_DEVIATION (50.0000).",
      },
      {
        id: "t2-s2",
        title: "Settlement, EUR FX invoice & ledger balance (Finance & Billing)",
        detail:
          "Finalize settlement (-5000 minor) & draft EUR invoice as ACT-OPS-01; confirm 403 on issue; switch to ACT-ADM-01, issue & post partial payment -> verify 1010/1100 and Ledger BALANCED.",
      },
    ],
  },
  {
    id: "TRACK 03",
    title: "Supply Chain, Governance, Chaos Monkey & Audit QA",
    focus: "Budgets, SHA-256 documents, fault injection & read-only auditing",
    steps: [
      {
        id: "t3-s1",
        title: "PR -> PO -> Goods Receipt & Governance (Enterprise & QA Lab)",
        detail:
          "Create PR for PART-SEAL-GT01 as ACT-OPS-01, approve & issue PO as ACT-MNT-01, receive as ACT-OPS-01 (stock 1.0000 -> 3.0000), publish DOC-SOP-K101 v2 with SHA-256.",
      },
      {
        id: "t3-s2",
        title: "Chaos Monkey, Exploratory Seed & Auditor verification",
        detail:
          "Run Exploratory Step (HESPERIA-EXP-42) and Chaos Monkey fault drills as ACT-ADM-01; switch to ACT-AUD-01 (Kauã Guarani) to inspect Dual Audit Trail and Refresh BI Overview.",
      },
    ],
  },
];

const QA_BOARD_STORIES = [
  {
    id: "HES-01",
    domain: "Operations & SCADA",
    title: "Telemetry Validation & 4-State Alarm Integrity",
    criteria: [
      "Reject unit mismatch and non-null ABSENT/INVALID readings with HTTP 422.",
      "Transition alarm cleanly: ACTIVE_UNACK -> ACTIVE_ACK / RTN_UNACK -> NORMAL.",
      "Reject CLEAR while alarm is ACTIVE_UNACK or ACTIVE_ACK (HTTP 409 STATE_CONFLICT).",
    ],
    ref: "POST /api/v1/telemetry · POST /api/v1/alarms/[id]/transition",
  },
  {
    id: "HES-02",
    domain: "Asset Management",
    title: "Work Order SoD, Criticality Authority & Causal Capacity",
    criteria: [
      "Block requester self-approval/rejection with HTTP 403 SOD_VIOLATION.",
      "Reduce OPU-NORTE-01 availableCapacityBpd on execute and restore on complete.",
      "Persist REJECTED attempts in audit_logs outside rolled-back transactions.",
    ],
    ref: "POST /api/v1/work-orders · .../review · .../execute · .../complete",
  },
  {
    id: "HES-03",
    domain: "Oil, Gas & Power",
    title: "Industrial Unit Precision & Simulated Clock Determinism",
    criteria: [
      "Compute thermal VCF at 15 °C vs 60 °F using ASTM/API constants.",
      "Convert Gas Sm3 to MJ and MMBtu using batch PCS/HHV (1055.05585262 MJ/MMBtu).",
      "Advance simulated clock strictly forward as ACT-ADM-01 to process PREVENTIVE_PLAN_DUE.",
    ],
    ref: "POST /api/v1/oil/movements · /gas/movements · /power/* · /time/advance",
  },
  {
    id: "HES-04",
    domain: "Energy Trading",
    title: "Pricing Models, Credit Ceiling & Row-Locked Allocation",
    criteria: [
      "Enforce FIXED / FLOATING / HYBRID pricing in integer minor units.",
      "Block trades exceeding creditLimitMinor (422) and self-approval (403).",
      "Serialize concurrent physical allocation via PostgreSQL SELECT ... FOR UPDATE.",
    ],
    ref: "POST /api/v1/trading/trades · .../review · /schedules · .../deliver",
  },
  {
    id: "HES-05",
    domain: "Finance & Billing",
    title: "FX Multi-Currency Preservation & Balanced Double-Entry Ledger",
    criteria: [
      "Preserve originalCurrency, originalAmountMinor and fxRateApplied alongside USD reporting.",
      "Enforce SoD and approval limits on invoice issue; block AP over-budget (422).",
      "Guarantee totalDebitMinor === totalCreditMinor across all journal_lines.",
    ],
    ref: "POST /api/v1/finance/settlements · /invoices · .../issue · /payments",
  },
  {
    id: "HES-06",
    domain: "Enterprise & QA Lab",
    title: "Supply Chain Budgets, Immutable Docs, Chaos Monkey & Audit",
    criteria: [
      "Commit EXPENSE budget on PO creation and move committed -> actual on Goods Receipt.",
      "Append immutable document versions with SHA-256 checksums.",
      "Keep Chaos Monkey fault injections identifiable, reversible and traceable in audit_logs.",
    ],
    ref: "POST /api/v1/supply-chain/* · /governance/records · PUT /api/v1/qa-lab/config",
  },
];

const DESIGN_TOKENS = [
  { name: "Background (canvas)", hex: "#F8FAFC", role: "Main page background" },
  { name: "Surface (surface)", hex: "#FFFFFF", role: "Cards, panels & tables" },
  {
    name: "Surface Muted (surface-muted)",
    hex: "#F1F5F9",
    role: "Subtle containers & table headers",
  },
  { name: "Border (border)", hex: "#E2E8F0", role: "1px hairline dividers" },
  { name: "Primary Text (ink.primary)", hex: "#0F172A", role: "Headings & values" },
  { name: "Secondary Text (ink.secondary)", hex: "#475569", role: "Labels & copy" },
  { name: "Action / Accent (brand.primary)", hex: "#0284C7", role: "Primary actions & active tab" },
  { name: "Normal / Success (semantic.ok)", hex: "#059669", role: "Operational & balanced states" },
  { name: "Warning (semantic.warn)", hex: "#D97706", role: "Degraded, pending & QA flags" },
  { name: "Critical / Error (semantic.danger)", hex: "#DC2626", role: "Alarms, outages & blocked states" },
];

const LAB_COMMS = [
  {
    sender: "Danae Seriphos",
    code: "ACT-OPS-01",
    role: "Field Operations Engineer",
    tag: "BASELINE DATA",
    message:
      "Initial session starts under ACT-OPS-01 at facility FAC-NORTE-01. Compressor AST-COMP-01 (TAG-COMP01-VIB) holds 12 deterministic monthly readings (2.15–2.49 mm/s) linked to OPU-NORTE-01 (50,000 bpd nominal / 42,500 bpd realized).",
  },
  {
    sender: "Wei Zhang",
    code: "ACT-MNT-01",
    role: "Maintenance Reliability Supervisor",
    tag: "SOD & CRITICALITY",
    message:
      "ACT-OPS-01 can raise work orders and purchase requisitions, but cannot self-approve them (403 SOD_VIOLATION). Switch to ACT-MNT-01 to approve CRITICAL work orders (maxCriticalityLevel = 4) and PR -> PO procurement.",
  },
  {
    sender: "Sofia Alencar",
    code: "ACT-ADM-01",
    role: "Operations Control Administrator",
    tag: "ADMIN & CHAOS MONKEY",
    message:
      "Time advance, trade approvals, physical delivery, invoice issuance, payment posting, Exploratory Mode, Chaos Monkey Fault Controls and Baseline Reset require ACT-ADM-01. Note that /api/v1/qa-lab/config and /api/health are exempt from injected 429/500/504 faults.",
  },
  {
    sender: "Kauã Guarani",
    code: "ACT-AUD-01",
    role: "Internal QA & Compliance Auditor",
    tag: "AUDIT & BI",
    message:
      "Only ACT-ADM-01 and ACT-AUD-01 hold audit:read permission to inspect the Dual Audit Trail. Every REJECTED, FAILED and QA_INJECTED_FAULT attempt survives rollbacks and Workspace Epoch resets.",
  },
  {
    sender: "Hermes",
    code: "AI COLLABORATOR",
    role: "Project Documentation & QA Support",
    tag: "TRACEABILITY",
    message:
      "Every API response carries X-Hesperia-Correlation-Id and X-Hesperia-QA-Injected headers. Real-Data BI (/api/v1/reports/overview) aggregates live PostgreSQL state without fabricated numbers.",
  },
];

export function QaStudyHub({
  isOpen,
  activeSection,
  onSelectSection,
  onClose,
}: QaStudyHubProps) {
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>(
    {}
  );

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentMeta =
    STUDY_HUB_SECTIONS.find((s) => s.id === activeSection) ??
    STUDY_HUB_SECTIONS[0];

  function toggleStep(stepId: string) {
    setCompletedSteps((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qa-study-hub-title"
      data-testid="qa-study-hub-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/40 p-3 sm:p-6"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-border bg-canvas shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-5 py-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-brand-primary">
              HESPERIA LAB · QA STUDY HUB
            </p>
            <h2
              id="qa-study-hub-title"
              className="mt-0.5 text-lg font-semibold text-ink-primary sm:text-xl"
            >
              {currentMeta?.code} · {currentMeta?.label}
            </h2>
          </div>

          <button
            type="button"
            data-testid="close-study-hub-btn"
            onClick={onClose}
            className="rounded-md border border-border bg-surface-muted px-3 py-1.5 font-mono text-xs font-semibold text-ink-primary transition-colors hover:border-ink-muted hover:bg-border/40"
          >
            ESC / Close
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
          <nav
            aria-label="QA Study Hub sections"
            className="border-b border-border bg-surface p-3 md:col-span-4 md:border-b-0 md:border-r md:overflow-y-auto"
          >
            <ul className="space-y-1">
              {STUDY_HUB_SECTIONS.map((item) => {
                const isSelected = item.id === activeSection;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      data-testid={`study-hub-item-${item.id}`}
                      aria-current={isSelected ? "page" : undefined}
                      onClick={() => onSelectSection(item.id)}
                      className={`flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? "border-brand-primary bg-sky-50/70 text-ink-primary"
                          : "border-transparent bg-transparent text-ink-secondary hover:border-border hover:bg-surface-muted/60 hover:text-ink-primary"
                      }`}
                    >
                      <span
                        className={`font-mono text-xs font-semibold ${
                          isSelected ? "text-brand-primary" : "text-ink-muted"
                        }`}
                      >
                        {item.code}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold uppercase tracking-wide">
                          {item.label}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-ink-muted">
                          {item.subtitle}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="overflow-y-auto p-5 md:col-span-8">
            {activeSection === "01" ? (
              <div className="space-y-5 text-sm text-ink-secondary">
                <div className="space-y-2 rounded-lg border border-border bg-surface p-5">
                  <h3 className="text-base font-semibold text-ink-primary">
                    What is Hesperia Energy &amp; Trading?
                  </h3>
                  <p className="leading-relaxed">
                    Hesperia Energy &amp; Trading is a simulated international
                    energy enterprise platform built explicitly as a{" "}
                    <strong className="font-semibold text-ink-primary">
                      System Under Test (SUT)
                    </strong>{" "}
                    for manual, exploratory, API, concurrency, RBAC/SoD, and
                    end-to-end Quality Assurance practice.
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Every facility, asset, person, counterparty, contract,
                    measurement, and financial record is fictional. Each visitor
                    receives an isolated PostgreSQL workspace seeded with a
                    deterministic 12-month baseline.
                  </p>
                </div>

                <div className="space-y-3 rounded-lg border border-border bg-surface p-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-primary">
                    How to Use This Sandbox (4-Step Workflow)
                  </h3>
                  <ol className="space-y-3 text-xs leading-relaxed">
                    <li>
                      <strong className="text-ink-primary">
                        1. Check Business Rules &amp; QA Board:
                      </strong>{" "}
                      Review sections <code className="font-mono">02</code> and{" "}
                      <code className="font-mono">05</code> before testing so
                      you know the exact preconditions, SoD actors, and expected
                      status codes.
                    </li>
                    <li>
                      <strong className="text-ink-primary">
                        2. Switch Personas &amp; Inspect Network:
                      </strong>{" "}
                      Access begins as Danae Seriphos (
                      <code className="font-mono">ACT-OPS-01</code>). Switch
                      collaborators in the Persona Strip and keep DevTools
                      (F12) Network open to inspect{" "}
                      <code className="font-mono">
                        X-Hesperia-Correlation-Id
                      </code>{" "}
                      and HTTP{" "}
                      <code className="font-mono">200/201/403/409/422</code>{" "}
                      envelopes.
                    </li>
                    <li>
                      <strong className="text-ink-primary">
                        3. Practice Chaos Monkey &amp; Audits:
                      </strong>{" "}
                      Use{" "}
                      <strong className="text-ink-primary">
                        Enterprise &amp; QA Lab
                      </strong>{" "}
                      (as <code className="font-mono">ACT-ADM-01</code>) to
                      inject <code className="font-mono">429/500/504</code>,
                      bypass client validation, disable idempotency, or trigger
                      stale-balance UI desync, then verify resilience in the{" "}
                      <strong className="text-ink-primary">
                        Dual Audit Trail
                      </strong>
                      .
                    </li>
                    <li>
                      <strong className="text-ink-primary">
                        4. Reset Baseline Anytime:
                      </strong>{" "}
                      Switch to Sofia Alencar (
                      <code className="font-mono">ACT-ADM-01</code>) and click{" "}
                      <strong className="text-ink-primary">
                        Reset Baseline (Admin Only)
                      </strong>{" "}
                      in the header to restore the 12-month baseline (new Epoch,
                      prior audit records preserved).
                    </li>
                  </ol>
                </div>
              </div>
            ) : null}

            {activeSection === "02" ? (
              <div className="space-y-4">
                {BUSINESS_RULES.map((rule) => (
                  <article
                    key={rule.domain}
                    className="space-y-2.5 rounded-lg border border-border bg-surface p-4 text-xs"
                  >
                    <h3 className="text-sm font-semibold text-ink-primary">
                      {rule.domain}
                    </h3>
                    <dl className="space-y-1.5 leading-relaxed text-ink-secondary">
                      <div>
                        <dt className="inline font-semibold text-ink-primary">
                          Purpose:{" "}
                        </dt>
                        <dd className="inline">{rule.purpose}</dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-ink-primary">
                          Conditions:{" "}
                        </dt>
                        <dd className="inline">{rule.conditions}</dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-ink-primary">
                          Actors &amp; Permissions:{" "}
                        </dt>
                        <dd className="inline font-mono text-[11px]">
                          {rule.actors}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-semantic-danger">
                          Exceptions:{" "}
                        </dt>
                        <dd className="inline">{rule.exceptions}</dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-semantic-ok">
                          Consequences:{" "}
                        </dt>
                        <dd className="inline">{rule.consequences}</dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            ) : null}

            {activeSection === "03" ? (
              <div className="space-y-4">
                <p className="text-xs text-ink-muted">
                  Local study checklist to guide hands-on exploration across the
                  five Workspace tabs.
                </p>
                {STUDY_TRACKS.map((track) => (
                  <section
                    key={track.id}
                    className="space-y-3 rounded-lg border border-border bg-surface p-4"
                  >
                    <div>
                      <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-brand-primary">
                        {track.id}
                      </p>
                      <h3 className="text-sm font-semibold text-ink-primary">
                        {track.title}
                      </h3>
                      <p className="text-xs text-ink-muted">{track.focus}</p>
                    </div>
                    <div className="space-y-2 border-t border-border pt-3">
                      {track.steps.map((step) => {
                        const checked = Boolean(completedSteps[step.id]);
                        return (
                          <label
                            key={step.id}
                            className="flex cursor-pointer items-start gap-2.5 rounded border border-border bg-canvas/50 p-2.5 text-xs hover:bg-surface-muted/50"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleStep(step.id)}
                              className="mt-0.5"
                            />
                            <span>
                              <span
                                className={`block font-semibold ${
                                  checked
                                    ? "text-semantic-ok line-through"
                                    : "text-ink-primary"
                                }`}
                              >
                                {step.title}
                              </span>
                              <span className="mt-0.5 block leading-relaxed text-ink-secondary">
                                {step.detail}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            ) : null}

            {activeSection === "04" ? (
              <div className="space-y-4 text-xs">
                <div className="space-y-3 rounded-lg border border-border bg-surface p-5">
                  <h3 className="text-sm font-semibold text-ink-primary">
                    Core QA Drills &amp; Chaos Monkey Integration
                  </h3>
                  <ol className="space-y-3 leading-relaxed text-ink-secondary">
                    <li>
                      <strong className="text-ink-primary">
                        1. Client vs. Server Validation (HTTP 422):
                      </strong>{" "}
                      As <code className="font-mono">ACT-ADM-01</code> in{" "}
                      <strong>Enterprise &amp; QA Lab → Chaos Monkey</strong>,
                      enable <em>Bypass Client Validation</em> and apply config.
                      Switch to <code className="font-mono">ACT-OPS-01</code>,
                      submit a mismatched unit (e.g.{" "}
                      <code className="font-mono">bar</code>) on{" "}
                      <strong>Operations &amp; Assets</strong>, and confirm
                      server returns{" "}
                      <code className="font-mono">422 VALIDATION_ERROR</code>{" "}
                      and logs <code className="font-mono">REJECTED</code>.
                    </li>
                    <li>
                      <strong className="text-ink-primary">
                        2. Outage &amp; Timeout Injection (HTTP 429 / 500 / 504):
                      </strong>{" "}
                      Select HTTP 429, 500 or 504 targeting{" "}
                      <code className="font-mono">/api/v1/telemetry</code> as{" "}
                      <code className="font-mono">ACT-ADM-01</code>. Execute
                      telemetry and confirm{" "}
                      <code className="font-mono">X-Hesperia-QA-Injected: true</code>
                      , <code className="font-mono">QA_INJECTED_FAULT</code> in
                      audit logs, zero DB mutation, and that{" "}
                      <code className="font-mono">/api/v1/qa-lab/config</code>{" "}
                      plus <code className="font-mono">/api/health</code> stay
                      exempt.
                    </li>
                    <li>
                      <strong className="text-ink-primary">
                        3. Idempotency Bypass &amp; Concurrency (HTTP 409):
                      </strong>{" "}
                      Normally, duplicate{" "}
                      <code className="font-mono">Idempotency-Key</code>{" "}
                      requests are serialized via{" "}
                      <code className="font-mono">pg_advisory_xact_lock</code>{" "}
                      and divergent payloads return{" "}
                      <code className="font-mono">409 IDEMPOTENCY_CONFLICT</code>
                      . Enabling <em>Disable Idempotency Protection</em> skips
                      replay protection and flags{" "}
                      <code className="font-mono">QA_INJECTED_FAULT</code> in
                      audit logs.
                    </li>
                    <li>
                      <strong className="text-ink-primary">
                        4. Stale Balance Simulation (UI Desync Hunting):
                      </strong>{" "}
                      Enable <em>Flag Stale State / Concurrency Simulation</em>{" "}
                      in Chaos Monkey. The UI intentionally renders a stale
                      capacity figure tagged{" "}
                      <code className="font-mono">STALE_UI_DESYNC</code> in{" "}
                      <strong>Operations &amp; Assets</strong>; compare it
                      against the true server payload from{" "}
                      <code className="font-mono">GET /api/v1/workspace</code>{" "}
                      in DevTools Network.
                    </li>
                    <li>
                      <strong className="text-ink-primary">
                        5. RBAC, SoD &amp; Read-Only Auditor (HTTP 403):
                      </strong>{" "}
                      Attempt self-approval on a Work Order, Trade, PR or Draft
                      Invoice to trigger{" "}
                      <code className="font-mono">403 SOD_VIOLATION</code>, then
                      switch to Kauã Guarani (
                      <code className="font-mono">ACT-AUD-01</code>) to verify
                      the Dual Audit Trail and live BI overview.
                    </li>
                  </ol>
                </div>
              </div>
            ) : null}

            {activeSection === "05" ? (
              <div className="space-y-3">
                {QA_BOARD_STORIES.map((story) => (
                  <article
                    key={story.id}
                    className="space-y-2 rounded-lg border border-border bg-surface p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-brand-primary">
                        {story.id} · {story.domain}
                      </span>
                      <span className="rounded border border-semantic-ok/30 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-semantic-ok">
                        READY FOR QA
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-ink-primary">
                      {story.title}
                    </h3>
                    <ul className="list-disc space-y-1 pl-4 text-ink-secondary">
                      {story.criteria.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                    <p className="font-mono text-[11px] text-ink-muted">
                      Endpoints: {story.ref}
                    </p>
                  </article>
                ))}
              </div>
            ) : null}

            {activeSection === "06" ? (
              <div className="space-y-4 text-xs">
                <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
                  <h3 className="text-sm font-semibold text-ink-primary">
                    Light Precision Design Tokens
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {DESIGN_TOKENS.map((token) => (
                      <div
                        key={token.name}
                        className="flex items-center gap-3 rounded border border-border bg-canvas/50 p-2.5"
                      >
                        <span
                          aria-hidden="true"
                          className="h-7 w-7 shrink-0 rounded border border-border"
                          style={{ backgroundColor: token.hex }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-ink-primary">
                            {token.name}{" "}
                            <code className="font-mono font-normal text-ink-muted">
                              ({token.hex})
                            </code>
                          </span>
                          <span className="block text-[11px] text-ink-secondary">
                            {token.role}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 rounded-lg border border-border bg-surface p-4 leading-relaxed text-ink-secondary">
                  <h3 className="text-sm font-semibold text-ink-primary">
                    Visual &amp; Accessibility Rules
                  </h3>
                  <ul className="list-disc space-y-1 pl-4">
                    <li>
                      Monochromatic line icons across the five Workspace tabs,
                      always paired with text labels.
                    </li>
                    <li>
                      Semantic colors reserved strictly for operational states,
                      SCADA alarms and QA findings — never on persona avatars.
                    </li>
                    <li>
                      Numeric quantities, monetary values and telemetry use{" "}
                      <code className="font-mono">tabular-nums</code> and
                      explicit units / ISO 4217 currency codes.
                    </li>
                    <li>
                      Keyboard navigation (<code className="font-mono">Tab</code>
                      , <code className="font-mono">ArrowLeft/Right</code>,{" "}
                      <code className="font-mono">Home/End</code>,{" "}
                      <code className="font-mono">Escape</code>) and visible{" "}
                      <code className="font-mono">2px</code> focus outlines.
                    </li>
                  </ul>
                </div>
              </div>
            ) : null}

            {activeSection === "07" ? (
              <div className="space-y-3">
                {LAB_COMMS.map((comm) => (
                  <article
                    key={comm.code}
                    className="space-y-1.5 rounded-lg border border-border bg-surface p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink-primary">
                        {comm.sender}{" "}
                        <span className="font-mono font-normal text-ink-muted">
                          ({comm.code} · {comm.role})
                        </span>
                      </span>
                      <span className="rounded border border-border bg-surface-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-secondary">
                        {comm.tag}
                      </span>
                    </div>
                    <p className="leading-relaxed text-ink-secondary">
                      {comm.message}
                    </p>
                  </article>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}