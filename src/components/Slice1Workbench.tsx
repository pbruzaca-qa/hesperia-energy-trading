"use client";

import { HesperisLogo } from "./HesperisLogo";
import {
  IconActivity,
  IconAlertTriangle,
  IconCheckCircle,
  IconPlayBolt,
  IconRefresh,
  IconRotateCcw,
  IconShieldCheck,
  IconUserBadge,
  IconWrench,
  IconXCircle,
} from "./HesperisIcons";
import { SiteFooter } from "./SiteFooter";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { HealthCheckBadge } from "./HealthCheckBadge";
import { QaStudyHub, type StudyHubSectionId } from "./QaStudyHub";
import {
  Slice2DomainsPanel,
  type GasMovementRow,
  type GasStreamRow,
  type InspectionRow,
  type OilMovementRow,
  type OilTankRow,
  type PowerGenerationRow,
  type PowerReservationRow,
  type PowerUnitRow,
  type PreventivePlanRow,
  type TemporalEventRow,
} from "./Slice2DomainsPanel";
import {
  Slice3TradingPanel,
  type ContractRow,
  type CounterpartyRow,
  type MarketIndexRow,
  type ScheduleRow,
  type TradeRow,
} from "./Slice3TradingPanel";
import {
  Slice4FinancePanel,
  type BudgetRow,
  type ChartAccountRow,
  type CostCenterRow,
  type FxRateRow,
  type InvoiceRow,
  type JournalEntryRow,
  type JournalLineRow,
  type PaymentRow,
  type SettlementRow,
} from "./Slice4FinancePanel";
import {
  Slice5EnterprisePanel,
  type ComplianceObligationRow,
  type DocumentRow,
  type DocumentVersionRow,
  type GoodsReceiptRow,
  type HseIncidentRow,
  type PurchaseOrderRow,
  type PurchaseRequisitionRow,
  type QaExecutionRow,
  type RiskAssessmentRow,
  type SparePartRow,
  type SupplierRow,
} from "./Slice5EnterprisePanel";

type ActorInfo = {
  id: string;
  employeeCode: string;
  displayName: string;
  jobTitle: string;
  isActive: boolean;
  department: { id: string; code: string; name: string } | null;
  role: {
    id: string;
    code: string;
    name: string;
    approvalLimitMinor: number;
    maxCriticalityLevel: number;
    permissions: string[];
  } | null;
};

type FacilityRow = {
  id: string;
  code: string;
  name: string;
  facilityType: string;
  location: string;
};

type AssetRow = {
  id: string;
  facilityId: string;
  code: string;
  name: string;
  assetClass: string;
  criticality: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  operationalStatus: "OPERATIONAL" | "DEGRADED" | "OUT_OF_SERVICE";
  availabilityPct: string;
  version: number;
};

type TelemetryPointRow = {
  id: string;
  assetId: string;
  tag: string;
  variableName: string;
  unit: string;
  minNormal: string;
  maxNormal: string;
  criticalThreshold: string;
};

type TelemetryReadingRow = {
  id: string;
  telemetryPointId: string;
  value: string | null;
  unit: string;
  quality: "NORMAL" | "ABNORMAL" | "ABSENT" | "DEGRADED" | "INVALID";
  sourceRef: string;
  simulatedAt: string;
  recordedAt: string;
};

type AlarmRow = {
  id: string;
  assetId: string;
  telemetryPointId: string;
  state: "ACTIVE_UNACK" | "ACTIVE_ACK" | "RTN_UNACK" | "NORMAL";
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  message: string;
  reactivationCount: number;
  activatedAt: string;
  acknowledgedAt: string | null;
  returnedToNormalAt: string | null;
  clearedAt: string | null;
  version: number;
};

type WorkOrderRow = {
  id: string;
  facilityId: string;
  assetId: string;
  alarmId: string | null;
  orderNumber: string;
  orderType: "CORRECTIVE" | "PREVENTIVE";
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status:
    | "DRAFT"
    | "PENDING_APPROVAL"
    | "APPROVED"
    | "IN_EXECUTION"
    | "COMPLETED"
    | "REJECTED"
    | "CANCELLED";
  title: string;
  description: string;
  capacityImpactPct: string;
  requesterActorId: string;
  approverActorId: string | null;
  rejectionReason: string | null;
  version: number;
  createdAt: string;
};

type AvailabilityEventRow = {
  id: string;
  assetId: string;
  workOrderId: string | null;
  availabilityKind: "PLANNED" | "UNPLANNED";
  capacityReductionPct: string;
  startsAt: string;
  endsAt: string | null;
  isActive: boolean;
};

type OilUnitRow = {
  id: string;
  facilityId: string;
  primaryAssetId: string;
  code: string;
  name: string;
  nominalCapacityBpd: string;
  availableCapacityBpd: string;
  realizedProductionBpd: string;
  referenceTempC: string;
  version: number;
};

type QaFaultConfigRow = {
  id: string;
  injectHttpStatus: 429 | 500 | 504 | null;
  targetRoutePattern: string | null;
  bypassClientValidation: boolean;
  disableIdempotency: boolean;
  staleBalanceSimulation: boolean;
  version: number;
  updatedAt: string;
};

type WorkspaceSnapshot = {
  workspace: {
    id: string;
    visitorKey: string;
    resetEpoch: number;
    simulatedNow: string;
    exploratoryModeEnabled: boolean;
    exploratorySeed: string | null;
    version: number;
  };
  activeSession: {
    id: string;
    isQaAutomation: boolean;
    activeActorId: string;
    activeActorCode: string;
    activeRoleCode: string;
    permissions: string[];
  };
  actors: ActorInfo[];
  facilities: FacilityRow[];
  assets: AssetRow[];
  telemetryPoints: TelemetryPointRow[];
  telemetryReadings: TelemetryReadingRow[];
  alarms: AlarmRow[];
  workOrders: WorkOrderRow[];
  availabilityEvents: AvailabilityEventRow[];
  oilUnits: OilUnitRow[];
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
  counterparties: CounterpartyRow[];
  marketIndices: MarketIndexRow[];
  contracts: ContractRow[];
  trades: TradeRow[];
  schedules: ScheduleRow[];
  fxRates: FxRateRow[];
  chartOfAccounts: ChartAccountRow[];
  costCenters: CostCenterRow[];
  budgets: BudgetRow[];
  settlements: SettlementRow[];
  invoices: InvoiceRow[];
  payments: PaymentRow[];
  journalEntries: JournalEntryRow[];
  journalLines: JournalLineRow[];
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
  qaFaultConfig: QaFaultConfigRow | null;
};

type AuditLogRow = {
  id: string;
  seq: number;
  resetEpoch: number;
  sessionId: string | null;
  actorId: string | null;
  correlationId: string;
  eventCategory: string;
  action: string;
  entityType: string;
  entityId: string | null;
  outcome: "SUCCESS" | "REJECTED" | "FAILED";
  reason: string | null;
  qaInjectedFault: boolean;
  simulatedAt: string;
  recordedAt: string;
};

type ApiMeta = {
  correlationId: string;
  qaInjectedFault?: boolean;
  replayedIdempotency?: boolean;
};

type ApiEnvelope<T> = {
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta: ApiMeta;
};

type BannerFeedback = {
  kind: "ok" | "error";
  httpStatus: number;
  endpoint: string;
  code: string;
  message: string;
  correlationId: string;
  qaInjectedFault: boolean;
};

type DomainTabId =
  | "operations"
  | "domains"
  | "trading"
  | "finance"
  | "enterprise";

type Slice1WorkbenchProps = {
  onBackToLanding?: () => void;
};

const DOMAIN_TABS: ReadonlyArray<{
  id: DomainTabId;
  label: string;
  icon: ReactNode;
}> = [
  {
    id: "operations",
    label: "Operations & Assets",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        className="h-4 w-4 shrink-0"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3.75 12h3.5l2.25-6 4.5 12 2.25-6h4"
        />
      </svg>
    ),
  },
  {
    id: "domains",
    label: "Oil, Gas & Power",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        className="h-4 w-4 shrink-0"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 3.75c-3.75 4.2-6 7.42-6 10.5a6 6 0 1 0 12 0c0-3.08-2.25-6.3-6-10.5Z"
        />
      </svg>
    ),
  },
  {
    id: "trading",
    label: "Energy Trading",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        className="h-4 w-4 shrink-0"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3 17.25 9 11.25l4.5 4.5L21 8.25m0 0v5.25m0-5.25h-5.25"
        />
      </svg>
    ),
  },
  {
    id: "finance",
    label: "Finance & Billing",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        className="h-4 w-4 shrink-0"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3.75 6.75h16.5v10.5H3.75V6.75Zm0 3.75h16.5m-12 3.75h3"
        />
      </svg>
    ),
  },
  {
    id: "enterprise",
    label: "Enterprise & QA Lab",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        className="h-4 w-4 shrink-0"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z"
        />
      </svg>
    ),
  },
];

function getInitials(displayName: string): string {
  const parts = displayName
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  const firstPart = parts[0];
  if (!firstPart) return "HE";
  const lastPart = parts[parts.length - 1];
  if (parts.length === 1 || !lastPart) {
    return firstPart.slice(0, 2).toUpperCase();
  }
  const first = firstPart.charAt(0);
  const last = lastPart.charAt(0);
  return `${first}${last}`.toUpperCase();
}

function formatUtc(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function formatBpd(raw: string): string {
  const [whole = "0", frac = "0000"] = raw.split(".");
  const wholeFormatted = Number(whole).toLocaleString("en-US");
  return `${wholeFormatted}.${frac}`;
}

function badgeClassForTone(
  tone: "ok" | "warn" | "danger" | "info" | "neutral"
): string {
  switch (tone) {
    case "ok":
      return "border-semantic-ok/30 bg-emerald-50 text-semantic-ok";
    case "warn":
      return "border-semantic-warn/30 bg-amber-50 text-semantic-warn";
    case "danger":
      return "border-semantic-danger/30 bg-red-50 text-semantic-danger";
    case "info":
      return "border-semantic-info/30 bg-sky-50 text-semantic-info";
    case "neutral":
      return "border-border bg-surface-muted text-ink-secondary";
  }
}

function toneForAlarmState(state: AlarmRow["state"]) {
  switch (state) {
    case "ACTIVE_UNACK":
      return "danger" as const;
    case "ACTIVE_ACK":
      return "warn" as const;
    case "RTN_UNACK":
      return "info" as const;
    case "NORMAL":
      return "ok" as const;
  }
}

function toneForAssetStatus(status: AssetRow["operationalStatus"]) {
  switch (status) {
    case "OPERATIONAL":
      return "ok" as const;
    case "DEGRADED":
      return "warn" as const;
    case "OUT_OF_SERVICE":
      return "danger" as const;
  }
}

function toneForWorkOrderStatus(status: WorkOrderRow["status"]) {
  switch (status) {
    case "PENDING_APPROVAL":
      return "warn" as const;
    case "APPROVED":
      return "info" as const;
    case "IN_EXECUTION":
      return "danger" as const;
    case "COMPLETED":
      return "ok" as const;
    case "REJECTED":
    case "CANCELLED":
    case "DRAFT":
      return "neutral" as const;
  }
}

export function Slice1Workbench({ onBackToLanding }: Slice1WorkbenchProps) {
  const [initializing, setInitializing] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [feedback, setFeedback] = useState<BannerFeedback | null>(null);
  const [activeTab, setActiveTab] = useState<DomainTabId>("operations");
  const [studyHubOpen, setStudyHubOpen] = useState(false);
  const [studyHubSection, setStudyHubSection] =
    useState<StudyHubSectionId>("01");

  const lastServerActorIdRef = useRef<string | null>(null);
  const tabRefs = useRef<Record<DomainTabId, HTMLButtonElement | null>>({
    operations: null,
    domains: null,
    trading: null,
    finance: null,
    enterprise: null,
  });

  const [selectedActorId, setSelectedActorId] = useState("");
  const [resetReason, setResetReason] = useState(
    "Restore 12-month baseline state"
  );

  const [telemetryValue, setTelemetryValue] = useState("8.200000");
  const [telemetryUnit, setTelemetryUnit] = useState("mm/s");
  const [telemetryQuality, setTelemetryQuality] = useState<
    "NORMAL" | "ABNORMAL" | "ABSENT" | "DEGRADED" | "INVALID"
  >("ABNORMAL");
  const [telemetrySourceRef, setTelemetrySourceRef] = useState(
    "SCADA-SIM-K101"
  );
  const [clientValidationHint, setClientValidationHint] = useState<
    string | null
  >(null);

  const [alarmNote, setAlarmNote] = useState("");

  const [woTitle, setWoTitle] = useState(
    "Replace K-101 Compressor Outboard Bearing"
  );
  const [woDescription, setWoDescription] = useState(
    "High bearing vibration detected on TAG-COMP01-VIB exceeding critical threshold."
  );
  const [woPriority, setWoPriority] = useState<
    "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"
  >("CRITICAL");
  const [woCapacityImpactPct, setWoCapacityImpactPct] = useState("36.5500");
  const [woRejectionReason, setWoRejectionReason] = useState(
    "Requires additional vibration diagnostics before scheduling."
  );

  const [qaHttpStatus, setQaHttpStatus] = useState<string>("NONE");
  const [qaRoutePattern, setQaRoutePattern] = useState<string>(
    "/api/v1/telemetry"
  );
  const [qaBypassClient, setQaBypassClient] = useState(false);
  const [qaDisableIdempotency, setQaDisableIdempotency] = useState(false);
  const [qaStaleBalance, setQaStaleBalance] = useState(false);

  const [auditEntries, setAuditEntries] = useState<AuditLogRow[]>([]);
  const [auditStatusMessage, setAuditStatusMessage] = useState<string | null>(
    null
  );
  const [auditCurrentEpochOnly, setAuditCurrentEpochOnly] = useState(false);

  const syncFormStateFromSnapshot = useCallback((data: WorkspaceSnapshot) => {
    if (lastServerActorIdRef.current !== data.activeSession.activeActorId) {
      lastServerActorIdRef.current = data.activeSession.activeActorId;
      setSelectedActorId(data.activeSession.activeActorId);
    }
    if (data.telemetryPoints[0]) {
      setTelemetryUnit(data.telemetryPoints[0].unit);
    }
    if (data.qaFaultConfig) {
      setQaHttpStatus(
        data.qaFaultConfig.injectHttpStatus !== null
          ? String(data.qaFaultConfig.injectHttpStatus)
          : "NONE"
      );
      setQaRoutePattern(data.qaFaultConfig.targetRoutePattern ?? "");
      setQaBypassClient(data.qaFaultConfig.bypassClientValidation);
      setQaDisableIdempotency(data.qaFaultConfig.disableIdempotency);
      setQaStaleBalance(data.qaFaultConfig.staleBalanceSimulation);
    }
  }, []);

  const refreshAuditLogs = useCallback(async (epochFilter?: number) => {
    try {
      const query =
        epochFilter !== undefined
          ? `?resetEpoch=${epochFilter}&limit=30`
          : "?limit=30";
      const res = await fetch(`/api/v1/audit-logs${query}`, {
        cache: "no-store",
      });
      const payload = (await res.json()) as ApiEnvelope<{
        entries: AuditLogRow[];
      }>;
      if (res.ok && payload.data) {
        setAuditEntries(payload.data.entries);
        setAuditStatusMessage(null);
      } else {
        setAuditEntries([]);
        setAuditStatusMessage(
          payload.error
            ? `HTTP ${res.status} (${payload.error.code}): ${payload.error.message}`
            : `HTTP ${res.status}: Unable to load audit logs.`
        );
      }
    } catch {
      setAuditStatusMessage("Network error while querying /api/v1/audit-logs.");
    }
  }, []);

const autoBootstrapAttemptedRef = useRef(false);

  const refreshWorkspace = useCallback(async (): Promise<
    "ok" | "unauthenticated" | "error"
  > => {
    try {
      const res = await fetch("/api/v1/workspace", { cache: "no-store" });
      if (res.status === 401) {
        lastServerActorIdRef.current = null;
        setSnapshot(null);
        return "unauthenticated";
      }
      const payload = (await res.json()) as ApiEnvelope<WorkspaceSnapshot>;
      if (res.ok && payload.data) {
        setSnapshot(payload.data);
        syncFormStateFromSnapshot(payload.data);
        if (payload.data.activeSession.permissions.includes("audit:read")) {
          void refreshAuditLogs(
            auditCurrentEpochOnly
              ? payload.data.workspace.resetEpoch
              : undefined
          );
        } else {
          setAuditEntries([]);
          setAuditStatusMessage(
            `Active role ${payload.data.activeSession.activeRoleCode} does not hold audit:read permission (switch to ACT-ADM-01 or ACT-AUD-01 to inspect the ledger).`
          );
        }
        return "ok";
      }
      return "error";
    } catch {
      // Handled by explicit action banners when invoked interactively
      return "error";
    }
  }, [auditCurrentEpochOnly, refreshAuditLogs, syncFormStateFromSnapshot]);

  useEffect(() => {
    let active = true;

    void (async () => {
      const status = await refreshWorkspace();
      if (!active) return;

      if (status === "unauthenticated" && !autoBootstrapAttemptedRef.current) {
        autoBootstrapAttemptedRef.current = true;
        try {
          const res = await fetch("/api/v1/session/bootstrap", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          });
          const payload = (await res.json()) as ApiEnvelope<unknown>;
          const correlationId =
            res.headers.get("X-Hesperis-Correlation-Id") ??
            payload.meta?.correlationId ??
            "n/a";
          const qaInjectedFault =
            res.headers.get("X-Hesperis-QA-Injected") === "true" ||
            Boolean(payload.meta?.qaInjectedFault);

          await refreshWorkspace();
          if (!active) return;

          if (!res.ok || payload.error) {
            setFeedback({
              kind: "error",
              httpStatus: res.status,
              endpoint: "/api/v1/session/bootstrap",
              code: payload.error?.code ?? "HTTP_ERROR",
              message:
                payload.error?.message ?? `Request failed (${res.status}).`,
              correlationId,
              qaInjectedFault,
            });
          } else {
            setFeedback({
              kind: "ok",
              httpStatus: res.status,
              endpoint: "/api/v1/session/bootstrap",
              code: payload.meta?.replayedIdempotency
                ? "IDEMPOTENCY_REPLAY"
                : "OK",
              message: "Workspace Bootstrap completed cleanly.",
              correlationId,
              qaInjectedFault,
            });
          }
        } catch {
          if (active) {
            setFeedback({
              kind: "error",
              httpStatus: 0,
              endpoint: "/api/v1/session/bootstrap",
              code: "NETWORK_ERROR",
              message: "Failed to reach /api/v1/session/bootstrap.",
              correlationId: "n/a",
              qaInjectedFault: false,
            });
          }
        }
      }

      if (active) {
        setInitializing(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [refreshWorkspace]);

  async function callApi<T>(params: {
    actionName: string;
    endpoint: string;
    method: "POST" | "PUT";
    body?: unknown;
    idempotencyKey?: string;
  }): Promise<boolean> {
    setBusyAction(params.actionName);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (params.idempotencyKey) {
        headers["Idempotency-Key"] = params.idempotencyKey;
      }

      const res = await fetch(params.endpoint, {
        method: params.method,
        headers,
        body: params.body !== undefined ? JSON.stringify(params.body) : "{}",
      });

      const payload = (await res.json()) as ApiEnvelope<T>;
      const correlationId =
        res.headers.get("X-Hesperis-Correlation-Id") ??
        payload.meta?.correlationId ??
        "n/a";
      const qaInjectedFault =
        res.headers.get("X-Hesperis-QA-Injected") === "true" ||
        Boolean(payload.meta?.qaInjectedFault);

      await refreshWorkspace();

      if (!res.ok || payload.error) {
        setFeedback({
          kind: "error",
          httpStatus: res.status,
          endpoint: params.endpoint,
          code: payload.error?.code ?? "HTTP_ERROR",
          message: payload.error?.message ?? `Request failed (${res.status}).`,
          correlationId,
          qaInjectedFault,
        });
        return false;
      }

      setFeedback({
        kind: "ok",
        httpStatus: res.status,
        endpoint: params.endpoint,
        code: payload.meta?.replayedIdempotency ? "IDEMPOTENCY_REPLAY" : "OK",
        message: `${params.actionName} completed cleanly.`,
        correlationId,
        qaInjectedFault,
      });
      return true;
    } catch {
      setFeedback({
        kind: "error",
        httpStatus: 0,
        endpoint: params.endpoint,
        code: "NETWORK_ERROR",
        message: `Failed to reach ${params.endpoint}.`,
        correlationId: "n/a",
        qaInjectedFault: false,
      });
      return false;
    } finally {
      setBusyAction(null);
    }
  }

  const primaryAsset = snapshot?.assets[0] ?? null;
  const primaryFacility = snapshot?.facilities[0] ?? null;
  const primaryPoint = snapshot?.telemetryPoints[0] ?? null;
  const primaryOilUnit = snapshot?.oilUnits[0] ?? null;

  const activeActor = useMemo(() => {
    if (!snapshot) return null;
    return (
      snapshot.actors.find(
        (a) => a.id === snapshot.activeSession.activeActorId
      ) ?? null
    );
  }, [snapshot]);

  const activeChaosInjections = useMemo(() => {
    const cfg = snapshot?.qaFaultConfig;
    if (!cfg) return [] as string[];
    const items: string[] = [];
    if (cfg.injectHttpStatus !== null) {
      items.push(
        `HTTP ${cfg.injectHttpStatus} (${cfg.targetRoutePattern?.trim() || "ALL_ROUTES"})`
      );
    }
    if (cfg.bypassClientValidation) items.push("Bypass Client Validation");
    if (cfg.disableIdempotency) items.push("Idempotency Disabled");
    if (cfg.staleBalanceSimulation) items.push("Stale Balance Simulation");
    return items;
  }, [snapshot]);

  const staleBalanceActive = Boolean(
    snapshot?.qaFaultConfig?.staleBalanceSimulation
  );

  const displayedOilAvailableBpd = primaryOilUnit
    ? formatBpd(primaryOilUnit.availableCapacityBpd)
    : "—";

  const openAlarm = useMemo(
    () => snapshot?.alarms.find((a) => a.state !== "NORMAL") ?? null,
    [snapshot]
  );
  const latestAlarm = openAlarm ?? snapshot?.alarms[0] ?? null;

  const actorLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const actor of snapshot?.actors ?? []) {
      map.set(actor.id, `${actor.employeeCode} (${actor.displayName})`);
    }
    return map;
  }, [snapshot]);

  function openStudyHubAt(section: StudyHubSectionId) {
    setStudyHubSection(section);
    setStudyHubOpen(true);
  }

  function handleTabKeyDown(
    e: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % DOMAIN_TABS.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + DOMAIN_TABS.length) % DOMAIN_TABS.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = DOMAIN_TABS.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const nextTab = DOMAIN_TABS[nextIndex];
      if (nextTab) {
        setActiveTab(nextTab.id);
        tabRefs.current[nextTab.id]?.focus();
      }
    }
  }

  async function handleBootstrapWorkspace() {
    await callApi({
      actionName: "Workspace Bootstrap",
      endpoint: "/api/v1/session/bootstrap",
      method: "POST",
      body: {},
    });
  }

  async function handleSwitchActor() {
    if (!selectedActorId) return;
    setClientValidationHint(null);
    await callApi({
      actionName: "Persona Switch",
      endpoint: "/api/v1/session/actor",
      method: "POST",
      body: { actorId: selectedActorId },
    });
  }

  async function handleResetWorkspace() {
    await callApi({
      actionName: "Workspace Baseline Reset",
      endpoint: "/api/v1/workspace/reset",
      method: "POST",
      body: { reason: resetReason.trim() || undefined },
      idempotencyKey: `reset-${Date.now()}`,
    });
  }

  async function handleRecordTelemetry(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryPoint) return;

    setClientValidationHint(null);
    const bypassClient = Boolean(snapshot?.qaFaultConfig?.bypassClientValidation);
    const requiresNull =
      telemetryQuality === "ABSENT" || telemetryQuality === "INVALID";
    const parsedValue = requiresNull ? null : telemetryValue.trim();

    if (!bypassClient) {
      if (telemetryUnit.trim() !== primaryPoint.unit) {
        setClientValidationHint(
          `Client check: Unit must match "${primaryPoint.unit}". Enable Chaos Monkey "Bypass Client Validation" to test server-side 422 enforcement.`
        );
        return;
      }
      if (!requiresNull && !/^-?\d+(?:\.\d+)?$/.test(parsedValue ?? "")) {
        setClientValidationHint(
          "Client check: Enter a valid decimal number for NORMAL/ABNORMAL/DEGRADED readings."
        );
        return;
      }
    }

    await callApi({
      actionName: "Record Telemetry Reading",
      endpoint: "/api/v1/telemetry",
      method: "POST",
      body: {
        telemetryPointId: primaryPoint.id,
        value: parsedValue,
        unit: telemetryUnit,
        quality: telemetryQuality,
        sourceRef: telemetrySourceRef,
      },
      idempotencyKey: `tel-${Date.now()}`,
    });
  }

  async function handleAlarmTransition(action: "ACKNOWLEDGE" | "CLEAR") {
    if (!latestAlarm) return;
    await callApi({
      actionName: `Alarm ${action}`,
      endpoint: `/api/v1/alarms/${latestAlarm.id}/transition`,
      method: "POST",
      body: {
        action,
        expectedVersion: latestAlarm.version,
        note: alarmNote.trim() || undefined,
      },
      idempotencyKey: `alarm-${latestAlarm.id}-${action}-${latestAlarm.version}`,
    });
  }

  async function handleCreateWorkOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryFacility || !primaryAsset) return;
    await callApi({
      actionName: "Create Corrective Work Order",
      endpoint: "/api/v1/work-orders",
      method: "POST",
      body: {
        facilityId: primaryFacility.id,
        assetId: primaryAsset.id,
        alarmId: openAlarm?.id ?? null,
        priority: woPriority,
        title: woTitle,
        description: woDescription,
        capacityImpactPct: woCapacityImpactPct,
      },
      idempotencyKey: `wo-create-${Date.now()}`,
    });
  }

  async function handleReviewWorkOrder(
    wo: WorkOrderRow,
    decision: "APPROVE" | "REJECT"
  ) {
    await callApi({
      actionName: `Work Order ${decision}`,
      endpoint: `/api/v1/work-orders/${wo.id}/review`,
      method: "POST",
      body: {
        decision,
        expectedVersion: wo.version,
        ...(decision === "REJECT"
          ? { rejectionReason: woRejectionReason }
          : {}),
      },
      idempotencyKey: `wo-review-${wo.id}-${decision}-${wo.version}`,
    });
  }

  async function handleExecuteWorkOrder(wo: WorkOrderRow) {
    await callApi({
      actionName: "Execute Work Order",
      endpoint: `/api/v1/work-orders/${wo.id}/execute`,
      method: "POST",
      body: { expectedVersion: wo.version },
      idempotencyKey: `wo-exec-${wo.id}-${wo.version}`,
    });
  }

  async function handleCompleteWorkOrder(wo: WorkOrderRow) {
    await callApi({
      actionName: "Complete Work Order",
      endpoint: `/api/v1/work-orders/${wo.id}/complete`,
      method: "POST",
      body: { expectedVersion: wo.version },
      idempotencyKey: `wo-comp-${wo.id}-${wo.version}`,
    });
  }

  async function handleSaveQaLabConfig(clearAll = false) {
    const currentVersion = snapshot?.qaFaultConfig?.version ?? 1;
    await callApi({
      actionName: clearAll
        ? "Clear Chaos Monkey Faults"
        : "Update Chaos Monkey Config",
      endpoint: "/api/v1/qa-lab/config",
      method: "PUT",
      body: clearAll
        ? {
            injectHttpStatus: null,
            targetRoutePattern: null,
            bypassClientValidation: false,
            disableIdempotency: false,
            staleBalanceSimulation: false,
            expectedVersion: currentVersion,
          }
        : {
            injectHttpStatus:
              qaHttpStatus === "NONE" ? null : Number(qaHttpStatus),
            targetRoutePattern: qaRoutePattern.trim() || null,
            bypassClientValidation: qaBypassClient,
            disableIdempotency: qaDisableIdempotency,
            staleBalanceSimulation: qaStaleBalance,
            expectedVersion: currentVersion,
          },
    });
  }

  const workspaceHeader = (
    <div className="sticky top-0 z-30">
      <header className="border-b border-border bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-3 md:flex-row md:items-center md:justify-between md:gap-4">
          <div className="flex shrink-0 items-center">
            {onBackToLanding ? (
              <button
                type="button"
                data-testid="back-to-landing-btn"
                onClick={onBackToLanding}
                className="whitespace-nowrap rounded transition-opacity hover:opacity-80"
                title="Return to Hesperis Grid entry screen"
              >
                <HesperisLogo variant="header" />
              </button>
            ) : (
              <HesperisLogo variant="header" />
            )}
          </div>

          <p className="min-w-0 text-xs text-ink-secondary md:text-center">
            Simulated environment. All assets, counterparties, operations and
            financial values are fictional.
          </p>

          {snapshot ? (
            <div className="shrink-0">
              <label htmlFor="reset-reason-input" className="sr-only">
                Reset audit reason (optional)
              </label>
              <input
                id="reset-reason-input"
                type="text"
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                placeholder="Reset audit reason"
                title="Optional reason recorded in audit_logs when resetting baseline"
                className="w-full rounded-md border border-border bg-canvas px-2.5 py-1 text-xs text-ink-primary md:w-44"
              />
            </div>
          ) : (
            <div className="hidden w-44 shrink-0 md:block" aria-hidden="true" />
          )}
        </div>
      </header>

      <div className="pointer-events-none mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 pt-2.5">
        <button
          type="button"
          data-testid="open-study-hub-btn"
          onClick={() => openStudyHubAt("01")}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/95 px-3.5 py-1.5 text-xs font-semibold text-ink-primary shadow-sm backdrop-blur-sm transition-colors hover:border-brand-primary hover:text-brand-primary"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            className="h-3.5 w-3.5"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"
            />
          </svg>
          <span>QA Study Hub</span>
        </button>

        {snapshot ? (
          <button
            type="button"
            data-testid="reset-workspace-btn"
            onClick={handleResetWorkspace}
            disabled={busyAction !== null}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-semantic-danger/40 bg-surface/95 px-3.5 py-1.5 text-xs font-semibold text-semantic-danger shadow-sm backdrop-blur-sm transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <IconRotateCcw className="h-3.5 w-3.5" />
            <span>Reset Baseline (Admin Only)</span>
          </button>
        ) : null}
      </div>
    </div>
  );

  if (initializing) {
    return (
      <>
        {workspaceHeader}
        <main
          id="main-content"
          className="mx-auto w-full max-w-6xl flex-1 px-6 py-8"
        >
          <section className="rounded-lg border border-border bg-surface p-6">
            <p className="font-mono text-sm text-ink-secondary">
              Loading / provisioning isolated workspace...
            </p>
          </section>
        </main>
        <SiteFooter variant="static" />
        <QaStudyHub
          isOpen={studyHubOpen}
          activeSection={studyHubSection}
          onSelectSection={setStudyHubSection}
          onClose={() => setStudyHubOpen(false)}
        />
      </>
    );
  }

  if (!snapshot) {
    return (
      <>
        {workspaceHeader}
        <main
          id="main-content"
          className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-6 py-8"
        >
          <section className="rounded-lg border border-border bg-surface p-6">
            <div className="max-w-2xl space-y-3">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-primary">
                Isolated Enterprise Workspace
              </p>
              <h1 className="text-xl font-semibold text-ink-primary">
                Initialize Isolated Visitor Workspace
              </h1>
              <p className="text-sm leading-relaxed text-ink-secondary">
                Each visitor receives an isolated PostgreSQL workspace seeded
                with a deterministic 12-month telemetry baseline, role-based
                fictional personnel, critical assets, oil storage &amp; thermal
                VCF, natural gas, power generation, preventive schedules,
                commercial trading, double-entry finance, supply chain,
                governance, exploratory mode, and real-data BI reporting.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  data-testid="bootstrap-workspace-btn"
                  onClick={handleBootstrapWorkspace}
                  disabled={busyAction !== null}
                  className="rounded-md bg-brand-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busyAction === "Workspace Bootstrap"
                    ? "Provisioning Workspace..."
                    : "Initialize Isolated Workspace"}
                </button>
              </div>
              {feedback && feedback.kind === "error" ? (
                <p
                  role="alert"
                  className="rounded-md border border-semantic-danger/30 bg-red-50 px-3 py-2 text-sm text-semantic-danger"
                >
                  HTTP {feedback.httpStatus} ({feedback.code}):{" "}
                  {feedback.message}
                </p>
              ) : null}
            </div>
          </section>
          <HealthCheckBadge />
        </main>
        <SiteFooter variant="static" />
        <QaStudyHub
          isOpen={studyHubOpen}
          activeSection={studyHubSection}
          onSelectSection={setStudyHubSection}
          onClose={() => setStudyHubOpen(false)}
        />
      </>
    );
  }

  const activeActorName =
    activeActor?.displayName ?? snapshot.activeSession.activeActorCode;
  const activeRoleLabel =
    activeActor?.role?.name ?? snapshot.activeSession.activeRoleCode;

  return (
    <>
      {workspaceHeader}
      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-6 py-6"
      >
        {/* Transversal Chaos Monkey Active Indicator */}
        {activeChaosInjections.length > 0 ? (
          <div
            role="status"
            data-testid="chaos-monkey-active-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-semantic-warn/40 bg-amber-50 px-4 py-2.5 text-xs text-ink-primary"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-semantic-warn/40 bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-semantic-warn">
                CHAOS MONKEY ACTIVE
              </span>
              <span className="font-mono text-ink-secondary">
                {activeChaosInjections.join(" · ")}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openStudyHubAt("04")}
                className="font-medium text-brand-primary hover:underline"
              >
                04 · QA Guide
              </button>
              {activeTab !== "enterprise" ? (
                <button
                  type="button"
                  onClick={() => setActiveTab("enterprise")}
                  className="rounded border border-border bg-surface px-2 py-0.5 font-medium text-ink-primary hover:bg-surface-muted"
                >
                  Manage in QA Lab
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Transversal API Feedback Banner */}
        {feedback ? (
          <div
            role={feedback.kind === "error" ? "alert" : "status"}
            aria-live="polite"
            data-testid="api-feedback-banner"
            className={`rounded-lg border px-4 py-3 text-sm ${
              feedback.kind === "ok"
                ? "border-semantic-ok/30 bg-emerald-50 text-ink-primary"
                : "border-semantic-danger/40 bg-red-50 text-semantic-danger"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-current/20 px-1.5 py-0.5 font-mono text-xs font-semibold">
                  HTTP {feedback.httpStatus} · {feedback.code}
                </span>
                <span className="font-mono text-xs text-ink-secondary">
                  {feedback.endpoint}
                </span>
                {feedback.qaInjectedFault ? (
                  <span className="rounded border border-semantic-warn/40 bg-amber-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-semantic-warn">
                    X-Hesperis-QA-Injected: true
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-ink-muted">
                  corr: {feedback.correlationId}
                </span>
                <button
                  type="button"
                  data-testid="dismiss-feedback-btn"
                  aria-label="Dismiss notification"
                  onClick={() => setFeedback(null)}
                  className="rounded px-1.5 py-0.5 font-mono text-xs font-semibold text-ink-secondary hover:bg-black/5 hover:text-ink-primary"
                >
                  ×
                </button>
              </div>
            </div>
            <p className="mt-1.5 font-medium">{feedback.message}</p>
          </div>
        ) : null}

        {/* Active Professional / Persona Strip (monochromatic neutral identity) */}
        <section
          aria-label="Active Professional and Workspace Context"
          className="rounded-lg border border-border bg-surface px-5 py-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                data-testid="persona-avatar"
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted font-mono text-sm font-semibold text-ink-primary"
              >
                {getInitials(activeActorName)}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-testid="persona-display-name"
                    className="text-sm font-semibold text-ink-primary"
                  >
                    {activeActorName}
                  </span>
                  <span
                    data-testid="persona-role-badge"
                    className="rounded border border-border bg-surface-muted px-2 py-0.5 font-mono text-[11px] font-medium text-ink-secondary"
                  >
                    {activeRoleLabel}
                  </span>
                  <span className="font-mono text-xs text-ink-muted">
                    {snapshot.activeSession.activeActorCode}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-ink-secondary">
                  <span data-testid="workspace-id-label">
                    WS: {snapshot.workspace.id.slice(0, 8)}…
                  </span>
                  <span
                    data-testid="reset-epoch-badge"
                    className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-semibold text-ink-primary"
                  >
                    Epoch #{snapshot.workspace.resetEpoch}
                  </span>
                  <span>
                    Clock: {formatUtc(snapshot.workspace.simulatedNow)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2.5">
              <div>
                <label
                  htmlFor="actor-switcher"
                  className="block text-[11px] font-medium uppercase tracking-wide text-ink-muted"
                >
                  Active Persona
                </label>
                <select
                  id="actor-switcher"
                  data-testid="actor-select"
                  value={selectedActorId}
                  onChange={(e) => setSelectedActorId(e.target.value)}
                  className="mt-1 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink-primary"
                >
                  {snapshot.actors.map((actor) => (
                    <option key={actor.id} value={actor.id}>
                      {actor.employeeCode} · {actor.displayName} (
                      {actor.role?.code ?? "NO_ROLE"})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                data-testid="switch-actor-btn"
                onClick={handleSwitchActor}
                disabled={
                  busyAction !== null ||
                  selectedActorId === snapshot.activeSession.activeActorId
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-brand-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                <IconUserBadge className="h-3.5 w-3.5" />
                <span>Switch Persona</span>
              </button>
            </div>
          </div>

          <details className="mt-3 border-t border-border pt-2.5">
            <summary className="cursor-pointer select-none text-xs font-medium text-ink-secondary hover:text-ink-primary">
              Active Session Permissions (
              {snapshot.activeSession.permissions.length})
            </summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {snapshot.activeSession.permissions.map((perm) => (
                <span
                  key={perm}
                  className="rounded border border-border bg-surface-muted px-2 py-0.5 font-mono text-[11px] text-ink-secondary"
                >
                  {perm}
                </span>
              ))}
            </div>
          </details>
        </section>

        {/* Five Domain Tabs */}
        <nav aria-label="Workspace domains" className="border-b border-border">
          <div
            role="tablist"
            aria-label="Enterprise Workspace Domains"
            className="flex items-center gap-1 overflow-x-auto pb-px"
          >
            {DOMAIN_TABS.map((tab, index) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`workspace-tab-${tab.id}`}
                  data-testid={`tab-${tab.id}`}
                  aria-selected={isSelected}
                  aria-controls={`workspace-tabpanel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                  className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors sm:text-sm ${
                    isSelected
                      ? "border-brand-primary bg-surface text-brand-primary"
                      : "border-transparent text-ink-secondary hover:border-border hover:text-ink-primary"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Active Tab Surface */}
        <div
          role="tabpanel"
          id={`workspace-tabpanel-${activeTab}`}
          aria-labelledby={`workspace-tab-${activeTab}`}
          className="space-y-6"
        >
          {activeTab === "operations" ? (
            <>
              <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                <div className="rounded-lg border border-border bg-surface p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs uppercase text-ink-muted">
                        {primaryAsset?.code ?? "ASSET"} ·{" "}
                        {primaryFacility?.code ?? "FACILITY"}
                      </p>
                      <h2 className="mt-0.5 text-base font-semibold text-ink-primary">
                        {primaryAsset?.name ?? "Critical Asset"}
                      </h2>
                    </div>
                    {primaryAsset ? (
                      <span
                        data-testid="asset-status-badge"
                        className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold ${badgeClassForTone(
                          toneForAssetStatus(primaryAsset.operationalStatus)
                        )}`}
                      >
                        {primaryAsset.operationalStatus}
                      </span>
                    ) : null}
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
                    <div>
                      <dt className="text-xs uppercase text-ink-muted">
                        Availability
                      </dt>
                      <dd
                        className="mt-0.5 font-mono text-base font-semibold tabular-nums text-ink-primary"
                        data-testid="asset-availability-pct"
                      >
                        {primaryAsset ? `${primaryAsset.availabilityPct}%` : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase text-ink-muted">
                        Criticality
                      </dt>
                      <dd className="mt-0.5 font-mono text-sm font-semibold text-ink-primary">
                        {primaryAsset?.criticality ?? "—"}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-lg border border-border bg-surface p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs uppercase text-ink-muted">
                        SCADA 4-State Alarm ({primaryPoint?.tag ?? "TAG"})
                      </p>
                      <h2 className="mt-0.5 text-base font-semibold text-ink-primary">
                        {latestAlarm ? latestAlarm.severity : "No Active Alarms"}
                      </h2>
                    </div>
                    {latestAlarm ? (
                      <span
                        data-testid="alarm-state-badge"
                        className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold ${badgeClassForTone(
                          toneForAlarmState(latestAlarm.state)
                        )}`}
                      >
                        {latestAlarm.state}
                      </span>
                    ) : (
                      <span
                        data-testid="alarm-state-badge"
                        className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold ${badgeClassForTone(
                          "ok"
                        )}`}
                      >
                        NORMAL
                      </span>
                    )}
                  </div>

                  {latestAlarm ? (
                    <div className="mt-3 space-y-3 border-t border-border pt-3">
                      <p className="text-xs text-ink-secondary">
                        {latestAlarm.message}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-ink-muted">
                        <span>v{latestAlarm.version}</span>
                        <span>
                          Reactivations: {latestAlarm.reactivationCount}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor="alarm-note-input" className="sr-only">
                          Alarm operator note
                        </label>
                        <input
                          id="alarm-note-input"
                          type="text"
                          value={alarmNote}
                          onChange={(e) => setAlarmNote(e.target.value)}
                          placeholder="Optional operator note"
                          className="min-w-0 flex-1 rounded-md border border-border bg-surface px-2.5 py-1 text-xs text-ink-primary"
                        />
                        <button
                          type="button"
                          data-testid="alarm-ack-btn"
                          onClick={() => handleAlarmTransition("ACKNOWLEDGE")}
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink-primary hover:bg-border/40 disabled:opacity-50"
                        >
                          <IconCheckCircle className="h-3.5 w-3.5 text-brand-primary" />
                          <span>Acknowledge</span>
                        </button>
                     <button
                          type="button"
                          data-testid="alarm-ack-btn"
                          onClick={() => handleAlarmTransition("ACKNOWLEDGE")}
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink-primary hover:bg-border/40 disabled:opacity-50"
                        >
                          <IconCheckCircle className="h-3.5 w-3.5 text-brand-primary" />
                          <span>Acknowledge</span>
                        </button>
                        <button
                          type="button"
                          data-testid="alarm-clear-btn"
                          onClick={() => handleAlarmTransition("CLEAR")}
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink-primary hover:bg-border/40 disabled:opacity-50"
                        >
                          <IconShieldCheck className="h-3.5 w-3.5 text-semantic-ok" />
                          <span>Clear</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-4 border-t border-border pt-3 text-xs text-ink-muted">
                      Record an out-of-range telemetry value to trigger{" "}
                      <code className="font-mono">ACTIVE_UNACK</code>.
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-surface p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs uppercase text-ink-muted">
                        {primaryOilUnit?.code ?? "OIL UNIT"} · Ref{" "}
                        {primaryOilUnit?.referenceTempC ?? "15.00"} °C
                      </p>
                      <h2 className="mt-0.5 text-base font-semibold text-ink-primary">
                        {primaryOilUnit?.name ?? "Oil Production Unit"}
                      </h2>
                    </div>
                    {staleBalanceActive ? (
                      <span
                        data-testid="oil-stale-desync-badge"
                        className="rounded border border-semantic-warn/40 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-semantic-warn"
                      >
                        STALE_UI_DESYNC
                      </span>
                    ) : null}
                  </div>

                  <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3">
                    <div>
                      <dt className="text-[11px] font-medium uppercase text-ink-muted">
                        Nominal
                      </dt>
                      <dd
                        className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink-primary"
                        data-testid="oil-nominal-bpd"
                      >
                        {primaryOilUnit
                          ? formatBpd(primaryOilUnit.nominalCapacityBpd)
                          : "—"}
                      </dd>
                      <dd className="font-mono text-[11px] text-ink-muted">
                        bpd
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium uppercase text-ink-muted">
                        Available
                      </dt>
                      <dd
                        className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                          staleBalanceActive
                            ? "text-semantic-warn"
                            : primaryOilUnit &&
                                primaryOilUnit.availableCapacityBpd !==
                                  primaryOilUnit.nominalCapacityBpd
                              ? "text-semantic-danger"
                              : "text-semantic-ok"
                        }`}
                        data-testid="oil-available-bpd"
                      >
                        {displayedOilAvailableBpd}
                      </dd>
                      <dd className="font-mono text-[11px] text-ink-muted">
                        bpd
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium uppercase text-ink-muted">
                        Realized
                      </dt>
                      <dd
                        className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-ink-primary"
                        data-testid="oil-realized-bpd"
                      >
                        {primaryOilUnit
                          ? formatBpd(primaryOilUnit.realizedProductionBpd)
                          : "—"}
                      </dd>
                      <dd className="font-mono text-[11px] text-ink-muted">
                        bpd
                      </dd>
                    </div>
                  </dl>
                  {staleBalanceActive ? (
                    <p className="mt-2 font-mono text-[11px] text-semantic-warn">
                      Chaos Monkey stale UI simulation active — verify server
                      truth in GET /api/v1/workspace.
                    </p>
                  ) : null}
                </div>
              </section>

              <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <form
                  onSubmit={handleRecordTelemetry}
                  className="rounded-lg border border-border bg-surface p-5 lg:col-span-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-primary">
                      Record Telemetry ({primaryPoint?.tag ?? "TAG"})
                    </h2>
                    {snapshot.qaFaultConfig?.bypassClientValidation ? (
                      <span className="rounded border border-semantic-warn/40 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-semantic-warn">
                        Client Validation Bypassed
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    Normal band: {primaryPoint?.minNormal} –{" "}
                    {primaryPoint?.maxNormal} {primaryPoint?.unit} · Critical
                    &ge; {primaryPoint?.criticalThreshold} {primaryPoint?.unit}
                  </p>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="telemetry-value-input"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        Reading Value
                      </label>
                      <input
                        id="telemetry-value-input"
                        data-testid="telemetry-value-input"
                        type="text"
                        value={telemetryValue}
                        onChange={(e) => setTelemetryValue(e.target.value)}
                        disabled={
                          telemetryQuality === "ABSENT" ||
                          telemetryQuality === "INVALID"
                        }
                        className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-sm text-ink-primary disabled:bg-surface-muted disabled:text-ink-muted"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="telemetry-unit-input"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        Unit
                      </label>
                      <input
                        id="telemetry-unit-input"
                        data-testid="telemetry-unit-input"
                        type="text"
                        value={telemetryUnit}
                        onChange={(e) => setTelemetryUnit(e.target.value)}
                        className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-sm text-ink-primary"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="telemetry-quality-select"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        Reading Quality
                      </label>
                      <select
                        id="telemetry-quality-select"
                        data-testid="telemetry-quality-select"
                        value={telemetryQuality}
                        onChange={(e) =>
                          setTelemetryQuality(
                            e.target.value as
                              | "NORMAL"
                              | "ABNORMAL"
                              | "ABSENT"
                              | "DEGRADED"
                              | "INVALID"
                          )
                        }
                        className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-sm text-ink-primary"
                      >
                        <option value="NORMAL">NORMAL</option>
                        <option value="ABNORMAL">ABNORMAL</option>
                        <option value="ABSENT">ABSENT (null)</option>
                        <option value="DEGRADED">DEGRADED</option>
                        <option value="INVALID">INVALID (null)</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="telemetry-source-input"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        Source Reference
                      </label>
                      <input
                        id="telemetry-source-input"
                        type="text"
                        value={telemetrySourceRef}
                        onChange={(e) => setTelemetrySourceRef(e.target.value)}
                        className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-sm text-ink-primary"
                      />
                    </div>
                  </div>

                  {clientValidationHint ? (
                    <p
                      role="alert"
                      className="mt-3 rounded border border-semantic-warn/40 bg-amber-50 px-3 py-2 text-xs text-semantic-warn"
                    >
                      {clientValidationHint}
                    </p>
                  ) : null}

                  <div className="mt-4">
                 <button
                      type="submit"
                      data-testid="submit-telemetry-btn"
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 rounded-md bg-brand-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
                    >
                      <IconActivity className="h-4 w-4" />
                      <span>
                        {busyAction === "Record Telemetry Reading"
                          ? "Recording..."
                          : "Submit Reading"}
                      </span>
                    </button>
                  </div>
                </form>

                <div className="rounded-lg border border-border bg-surface p-5 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-primary">
                      Telemetry Ledger (12-Month Baseline &amp; Live Readings)
                    </h2>
                    <span className="font-mono text-xs text-ink-muted">
                      {snapshot.telemetryReadings.length} shown
                    </span>
                  </div>

                  <div className="mt-3 max-h-64 overflow-auto rounded border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-surface-muted text-ink-secondary">
                        <tr>
                          <th className="px-3 py-2 font-medium">
                            Simulated At
                          </th>
                          <th className="px-3 py-2 font-medium">Value</th>
                          <th className="px-3 py-2 font-medium">Quality</th>
                          <th className="px-3 py-2 font-medium">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border font-mono">
                        {snapshot.telemetryReadings.map((r) => (
                          <tr key={r.id}>
                            <td className="whitespace-nowrap px-3 py-1.5 text-ink-secondary">
                              {formatUtc(r.simulatedAt)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-1.5 tabular-nums text-ink-primary">
                              {r.value !== null
                                ? `${r.value} ${r.unit}`
                                : `null (${r.unit})`}
                            </td>
                            <td className="whitespace-nowrap px-3 py-1.5">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[11px] ${badgeClassForTone(
                                  r.quality === "NORMAL"
                                    ? "ok"
                                    : r.quality === "ABNORMAL"
                                      ? "danger"
                                      : "warn"
                                )}`}
                              >
                                {r.quality}
                              </span>
                            </td>
                            <td className="px-3 py-1.5 text-ink-muted">
                              {r.sourceRef}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              <section className="space-y-5 rounded-lg border border-border bg-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-primary">
                      Maintenance Work Orders &amp; Causal Capacity Impact
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Server enforces Separation of Duties (requester &ne;
                      approver) and criticality authority before execution
                      reduces <code className="font-mono">OPU-NORTE-01</code>{" "}
                      available capacity.
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleCreateWorkOrder}
                  className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface-muted/50 p-4 md:grid-cols-12"
                >
                  <div className="md:col-span-4">
                    <label
                      htmlFor="wo-title-input"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Work Order Title
                    </label>
                    <input
                      id="wo-title-input"
                      data-testid="wo-title-input"
                      type="text"
                      value={woTitle}
                      onChange={(e) => setWoTitle(e.target.value)}
                      className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-ink-primary"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label
                      htmlFor="wo-desc-input"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Scope / Description
                    </label>
                    <input
                      id="wo-desc-input"
                      type="text"
                      value={woDescription}
                      onChange={(e) => setWoDescription(e.target.value)}
                      className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-ink-primary"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label
                      htmlFor="wo-priority-select"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Priority
                    </label>
                    <select
                      id="wo-priority-select"
                      data-testid="wo-priority-select"
                      value={woPriority}
                      onChange={(e) =>
                        setWoPriority(
                          e.target.value as
                            | "LOW"
                            | "MEDIUM"
                            | "HIGH"
                            | "CRITICAL"
                        )
                      }
                      className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-sm text-ink-primary"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="CRITICAL">CRITICAL</option>
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label
                      htmlFor="wo-impact-input"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Capacity Impact (%)
                    </label>
                    <input
                      id="wo-impact-input"
                      data-testid="wo-impact-input"
                      type="text"
                      value={woCapacityImpactPct}
                      onChange={(e) => setWoCapacityImpactPct(e.target.value)}
                      className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-sm tabular-nums text-ink-primary"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-12">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="wo-reject-reason"
                        className="text-xs font-medium text-ink-secondary"
                      >
                        Rejection Reason (if rejecting):
                      </label>
                      <input
                        id="wo-reject-reason"
                        type="text"
                        value={woRejectionReason}
                        onChange={(e) => setWoRejectionReason(e.target.value)}
                        className="w-72 rounded-md border border-border bg-surface px-2.5 py-1 text-xs text-ink-primary"
                      />
                    </div>
                    <button
                      type="submit"
                      data-testid="create-wo-btn"
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 rounded-md bg-brand-primary px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
                    >
                      <IconWrench className="h-4 w-4" />
                      <span>Create Work Order</span>
                    </button>
                  </div>
                </form>

                <div className="overflow-x-auto rounded border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-muted text-ink-secondary">
                      <tr>
                        <th className="px-3 py-2 font-medium">Order</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">Priority</th>
                        <th className="px-3 py-2 font-medium">Impact</th>
                        <th className="px-3 py-2 font-medium">
                          Requester / Approver
                        </th>
                        <th className="px-3 py-2 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {snapshot.workOrders.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-3 py-4 text-center text-ink-muted"
                          >
                            No work orders created in this epoch yet.
                          </td>
                        </tr>
                      ) : (
                        snapshot.workOrders.map((wo) => (
                          <tr
                            key={wo.id}
                            data-testid={`wo-row-${wo.orderNumber}`}
                          >
                            <td className="px-3 py-2">
                              <div className="font-mono font-semibold text-ink-primary">
                                {wo.orderNumber} (v{wo.version}) ·{" "}
                                {wo.orderType}
                              </div>
                              <div className="text-ink-secondary">
                                {wo.title}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2">
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${badgeClassForTone(
                                  toneForWorkOrderStatus(wo.status)
                                )}`}
                              >
                                {wo.status}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 font-mono text-ink-primary">
                              {wo.priority}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums text-ink-primary">
                              {wo.capacityImpactPct}%
                            </td>
                            <td className="px-3 py-2 font-mono text-ink-secondary">
                              <div>
                                Req:{" "}
                                {actorLabelMap.get(wo.requesterActorId) ??
                                  wo.requesterActorId}
                              </div>
                              <div>
                                App:{" "}
                                {wo.approverActorId
                                  ? (actorLabelMap.get(wo.approverActorId) ??
                                    wo.approverActorId)
                                  : "—"}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2">
                              <div className="flex flex-wrap gap-1.5">
                                {wo.status === "PENDING_APPROVAL" ? (
                                  <>
                                    <button
                                      type="button"
                                      data-testid="wo-approve-btn"
                                      onClick={() =>
                                        handleReviewWorkOrder(wo, "APPROVE")
                                      }
                                      disabled={busyAction !== null}
                                      className="inline-flex items-center gap-1 rounded border border-semantic-ok/40 bg-emerald-50 px-2 py-1 font-medium text-semantic-ok hover:bg-emerald-100 disabled:opacity-50"
                                    >
                                      <IconCheckCircle className="h-3.5 w-3.5" />
                                      <span>Approve</span>
                                    </button>
                                    <button
                                      type="button"
                                      data-testid="wo-reject-btn"
                                      onClick={() =>
                                        handleReviewWorkOrder(wo, "REJECT")
                                      }
                                      disabled={busyAction !== null}
                                      className="inline-flex items-center gap-1 rounded border border-semantic-danger/40 bg-red-50 px-2 py-1 font-medium text-semantic-danger hover:bg-red-100 disabled:opacity-50"
                                    >
                                      <IconXCircle className="h-3.5 w-3.5" />
                                      <span>Reject</span>
                                    </button>
                                  </>
                                ) : null}
                                {wo.status === "APPROVED" ? (
                                  <button
                                    type="button"
                                    data-testid="wo-execute-btn"
                                    onClick={() => handleExecuteWorkOrder(wo)}
                                    disabled={busyAction !== null}
                                    className="inline-flex items-center gap-1 rounded bg-brand-primary px-2.5 py-1 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
                                  >
                                    <IconPlayBolt className="h-3.5 w-3.5" />
                                    <span>Execute</span>
                                  </button>
                                ) : null}
                                {wo.status === "IN_EXECUTION" ? (
                                  <button
                                    type="button"
                                    data-testid="wo-complete-btn"
                                    onClick={() => handleCompleteWorkOrder(wo)}
                                    disabled={busyAction !== null}
                                    className="inline-flex items-center gap-1 rounded border border-semantic-ok/40 bg-emerald-50 px-2.5 py-1 font-medium text-semantic-ok hover:bg-emerald-100 disabled:opacity-50"
                                  >
                                    <IconShieldCheck className="h-3.5 w-3.5" />
                                    <span>Complete</span>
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

                {snapshot.availabilityEvents.length > 0 ? (
                  <div className="rounded border border-border p-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                      Asset Availability Events
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-2 font-mono text-xs">
                      {snapshot.availabilityEvents.map((ev) => (
                        <span
                          key={ev.id}
                          className={`rounded border px-2 py-1 ${badgeClassForTone(
                            ev.isActive ? "danger" : "neutral"
                          )}`}
                        >
                          {ev.availabilityKind} · -{ev.capacityReductionPct}% ·{" "}
                          {ev.isActive ? "ACTIVE" : "CLOSED"}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </section>
            </>
          ) : null}

          {activeTab === "domains" ? (
            <Slice2DomainsPanel
              workspace={snapshot.workspace}
              facilities={snapshot.facilities}
              assets={snapshot.assets}
              oilTanks={snapshot.oilTanks}
              oilMovements={snapshot.oilMovements}
              gasStreams={snapshot.gasStreams}
              gasMovements={snapshot.gasMovements}
              powerUnits={snapshot.powerUnits}
              powerGenerationRecords={snapshot.powerGenerationRecords}
              powerReservations={snapshot.powerReservations}
              inspections={snapshot.inspections}
              preventivePlans={snapshot.preventivePlans}
              temporalEvents={snapshot.temporalEvents}
              busyAction={busyAction}
              onExecuteCommand={callApi}
            />
          ) : null}

          {activeTab === "trading" ? (
            <Slice3TradingPanel
              workspace={snapshot.workspace}
              counterparties={snapshot.counterparties}
              marketIndices={snapshot.marketIndices}
              contracts={snapshot.contracts}
              trades={snapshot.trades}
              schedules={snapshot.schedules}
              oilTanks={snapshot.oilTanks}
              gasStreams={snapshot.gasStreams}
              powerUnits={snapshot.powerUnits}
              busyAction={busyAction}
              onExecuteCommand={callApi}
            />
          ) : null}

          {activeTab === "finance" ? (
            <Slice4FinancePanel
              workspace={snapshot.workspace}
              schedules={snapshot.schedules}
              fxRates={snapshot.fxRates}
              chartOfAccounts={snapshot.chartOfAccounts}
              costCenters={snapshot.costCenters}
              budgets={snapshot.budgets}
              settlements={snapshot.settlements}
              invoices={snapshot.invoices}
              payments={snapshot.payments}
              journalEntries={snapshot.journalEntries}
              journalLines={snapshot.journalLines}
              busyAction={busyAction}
              onExecuteCommand={callApi}
            />
          ) : null}

          {activeTab === "enterprise" ? (
            <>
              <Slice5EnterprisePanel
                workspace={snapshot.workspace}
                facilities={snapshot.facilities}
                assets={snapshot.assets}
                costCenters={snapshot.costCenters}
                suppliers={snapshot.suppliers}
                spareParts={snapshot.spareParts}
                purchaseRequisitions={snapshot.purchaseRequisitions}
                purchaseOrders={snapshot.purchaseOrders}
                goodsReceipts={snapshot.goodsReceipts}
                riskAssessments={snapshot.riskAssessments}
                hseIncidents={snapshot.hseIncidents}
                complianceObligations={snapshot.complianceObligations}
                documents={snapshot.documents}
                documentVersions={snapshot.documentVersions}
                qaExecutions={snapshot.qaExecutions}
                busyAction={busyAction}
                onExecuteCommand={callApi}
              />

              <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-lg border border-border bg-surface p-5 lg:col-span-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-primary">
                        Chaos Monkey · QA Lab Fault Controls
                      </h2>
                      <p className="mt-0.5 text-[11px] font-mono text-ink-muted">
                        Controlled, reversible &amp; audited fault injection
                      </p>
                    </div>
                    <span
                      data-testid="chaos-monkey-status-badge"
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${badgeClassForTone(
                        activeChaosInjections.length > 0 ? "warn" : "neutral"
                      )}`}
                    >
                      {activeChaosInjections.length > 0
                        ? "ACTIVE INJECTION"
                        : "IDLE"}
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-ink-muted">
                    Requires <code className="font-mono">WORKSPACE_ADMIN</code>{" "}
                    (<code className="font-mono">ACT-ADM-01</code>).{" "}
                    <code className="font-mono">/api/v1/qa-lab/config</code>{" "}
                    and <code className="font-mono">/api/health</code> are
                    anti-lockout exempt.
                  </p>

                  <div className="mt-3 rounded border border-border bg-surface-muted/60 px-3 py-2 text-[11px] text-ink-secondary">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink-primary">
                        Armed:{" "}
                        {activeChaosInjections.length > 0
                          ? activeChaosInjections.join(", ")
                          : "None"}
                      </span>
                      <button
                        type="button"
                        data-testid="chaos-open-qa-guide-btn"
                        onClick={() => openStudyHubAt("04")}
                        className="font-medium text-brand-primary hover:underline"
                      >
                        View 04 · QA Guide
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="qa-http-status"
                          className="block text-xs font-medium text-ink-secondary"
                        >
                          Inject HTTP Fault
                        </label>
                        <select
                          id="qa-http-status"
                          data-testid="qa-http-status-select"
                          value={qaHttpStatus}
                          onChange={(e) => setQaHttpStatus(e.target.value)}
                          className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink-primary"
                        >
                          <option value="NONE">None (Disabled)</option>
                          <option value="429">HTTP 429 (Rate Limit)</option>
                          <option value="500">HTTP 500 (Server Fault)</option>
                          <option value="504">
                            HTTP 504 (Gateway Timeout)
                          </option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="qa-route-pattern"
                          className="block text-xs font-medium text-ink-secondary"
                        >
                          Target Route Pattern
                        </label>
                        <input
                          id="qa-route-pattern"
                          data-testid="qa-route-pattern-input"
                          type="text"
                          value={qaRoutePattern}
                          onChange={(e) => setQaRoutePattern(e.target.value)}
                          placeholder="/api/v1/telemetry"
                          className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink-primary"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs text-ink-primary">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={qaBypassClient}
                          onChange={(e) => setQaBypassClient(e.target.checked)}
                        />
                        <span>
                          Bypass Client Validation (server 422 remains active)
                        </span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={qaDisableIdempotency}
                          onChange={(e) =>
                            setQaDisableIdempotency(e.target.checked)
                          }
                        />
                        <span>
                          Disable Idempotency Protection (logged in audit)
                        </span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={qaStaleBalance}
                          onChange={(e) => setQaStaleBalance(e.target.checked)}
                        />
                        <span>
                          Flag Stale State / Stale Balance UI Desync
                        </span>
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        data-testid="qa-apply-btn"
                        onClick={() => handleSaveQaLabConfig(false)}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1.5 rounded-md bg-brand-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-50"
                      >
                        <IconAlertTriangle className="h-3.5 w-3.5" />
                        <span>Apply Chaos Config</span>
                      </button>
                      <button
                        type="button"
                        data-testid="qa-clear-btn"
                        onClick={() => handleSaveQaLabConfig(true)}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink-primary hover:bg-border/40 disabled:opacity-50"
                      >
                        <IconShieldCheck className="h-3.5 w-3.5 text-semantic-ok" />
                        <span>Clear All Faults</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-surface p-5 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-primary">
                      Dual Audit Trail (Append-Only)
                    </h2>
                    <div className="flex items-center gap-3 text-xs">
                      <label className="flex items-center gap-1.5 text-ink-secondary">
                        <input
                          type="checkbox"
                          checked={auditCurrentEpochOnly}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setAuditCurrentEpochOnly(next);
                            void refreshAuditLogs(
                              next ? snapshot.workspace.resetEpoch : undefined
                            );
                          }}
                        />
                        <span>Current Epoch Only</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          void refreshAuditLogs(
                            auditCurrentEpochOnly
                              ? snapshot.workspace.resetEpoch
                              : undefined
                          )
                        }
                      className="inline-flex items-center gap-1 rounded border border-border bg-surface-muted px-2.5 py-1 font-medium text-ink-primary hover:bg-border/40"
                      >
                        <IconRefresh className="h-3.5 w-3.5" />
                        <span>Refresh</span>
                      </button>
                    </div>
                  </div>

                  {auditStatusMessage ? (
                    <p className="mt-3 rounded border border-border bg-surface-muted px-3 py-2 text-xs text-ink-secondary">
                      {auditStatusMessage}
                    </p>
                  ) : (
                    <div className="mt-3 max-h-64 overflow-auto rounded border border-border">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-surface-muted text-ink-secondary">
                          <tr>
                            <th className="px-2.5 py-2 font-medium">#</th>
                            <th className="px-2.5 py-2 font-medium">Epoch</th>
                            <th className="px-2.5 py-2 font-medium">Action</th>
                            <th className="px-2.5 py-2 font-medium">Outcome</th>
                            <th className="px-2.5 py-2 font-medium">
                              Reason / QA
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border font-mono">
                          {auditEntries.map((entry) => (
                            <tr key={entry.id}>
                              <td className="px-2.5 py-1.5 tabular-nums text-ink-muted">
                                {entry.seq}
                              </td>
                              <td className="px-2.5 py-1.5 tabular-nums text-ink-secondary">
                                E{entry.resetEpoch}
                              </td>
                              <td className="px-2.5 py-1.5 text-ink-primary">
                                {entry.action}
                              </td>
                              <td className="px-2.5 py-1.5">
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[11px] ${badgeClassForTone(
                                    entry.outcome === "SUCCESS"
                                      ? "ok"
                                      : entry.outcome === "REJECTED"
                                        ? "warn"
                                        : "danger"
                                  )}`}
                                >
                                  {entry.outcome}
                                </span>
                              </td>
                              <td className="px-2.5 py-1.5 text-ink-secondary">
                                {entry.qaInjectedFault ? "[QA_FAULT] " : ""}
                                {entry.reason ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            </>
          ) : null}
        </div>

        {/* Discrete PostgreSQL Infrastructure Probe (Workspace footer area) */}
        <HealthCheckBadge />
      </main>
<SiteFooter variant="static" />
      <QaStudyHub
        isOpen={studyHubOpen}
        activeSection={studyHubSection}
        onSelectSection={setStudyHubSection}
        onClose={() => setStudyHubOpen(false)}
      />
    </>
  );
}