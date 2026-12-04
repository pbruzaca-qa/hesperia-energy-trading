"use client";

import { useState } from "react";

export type CounterpartyRow = {
  id: string;
  code: string;
  name: string;
  creditLimitMinor: number;
  creditExposureMinor: number;
  isActive: boolean;
  version: number;
};

export type MarketIndexRow = {
  id: string;
  code: string;
  name: string;
  commodity: "OIL" | "GAS" | "POWER";
  unit: string;
  currency: string;
  latestPriceMinor: number;
  quotedAt: string;
  version: number;
};

export type ContractRow = {
  id: string;
  counterpartyId: string;
  contractNumber: string;
  commodity: "OIL" | "GAS" | "POWER";
  side: "BUY" | "SELL";
  pricingModel: "FIXED" | "FLOATING" | "HYBRID";
  fixedPriceMinor: number | null;
  marketIndexId: string | null;
  spreadMinor: number;
  currency: string;
  contractedQuantity: string;
  quantityUnit: string;
  referenceCondition: string;
  status: "DRAFT" | "ACTIVE" | "SUSPENDED" | "CLOSED";
  version: number;
};

export type TradeRow = {
  id: string;
  contractId: string;
  counterpartyId: string;
  tradeNumber: string;
  commodity: "OIL" | "GAS" | "POWER";
  side: "BUY" | "SELL";
  pricingModel: "FIXED" | "FLOATING" | "HYBRID";
  unitPriceMinor: number;
  currency: string;
  quantity: string;
  quantityUnit: string;
  notionalMinor: number;
  deliveryWindowStart: string;
  deliveryWindowEnd: string;
  status:
    | "PENDING_APPROVAL"
    | "CONFIRMED"
    | "ALLOCATED"
    | "DELIVERED"
    | "REJECTED"
    | "CANCELLED";
  requesterActorId: string;
  approverActorId: string | null;
  version: number;
};

export type ScheduleRow = {
  id: string;
  tradeId: string;
  scheduleNumber: string;
  sourceEntityType: "OIL_TANK" | "GAS_STREAM" | "POWER_UNIT";
  sourceEntityId: string;
  scheduledQuantity: string;
  deliveredQuantity: string;
  deviationQuantity: string;
  quantityUnit: string;
  status:
    | "SCHEDULED"
    | "IN_DELIVERY"
    | "DELIVERED"
    | "PARTIAL_DEVIATION"
    | "CANCELLED";
  version: number;
};

type Slice3TradingPanelProps = {
  workspace: {
    id: string;
    simulatedNow: string;
    version: number;
  };
  counterparties: CounterpartyRow[];
  marketIndices: MarketIndexRow[];
  contracts: ContractRow[];
  trades: TradeRow[];
  schedules: ScheduleRow[];
  oilTanks: Array<{
    id: string;
    code: string;
    physicalVolumeBbl: string;
    reservedVolumeBbl: string;
  }>;
  gasStreams: Array<{
    id: string;
    code: string;
    physicalVolumeSm3: string;
    reservedVolumeSm3: string;
  }>;
  powerUnits: Array<{
    id: string;
    code: string;
    availableCapacityMw: string;
  }>;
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

export function Slice3TradingPanel(props: Slice3TradingPanelProps) {
  const [selectedContractId, setSelectedContractId] = useState("");
  const [tradeQty, setTradeQty] = useState("500.0000");
  const [tradeRejectReason, setTradeRejectReason] = useState(
    "Credit/margin threshold review required."
  );

  const [selectedIndexId, setSelectedIndexId] = useState("");
  const [quoteMinorInput, setQuoteMinorInput] = useState("7800");

  const [deliverQtyInput, setDeliverQtyInput] = useState("450.0000");

  const activeContract =
    props.contracts.find((c) => c.id === selectedContractId) ??
    props.contracts[0] ??
    null;
  const activeIndex =
    props.marketIndices.find((m) => m.id === selectedIndexId) ??
    props.marketIndices[0] ??
    null;

  async function handleUpdateQuote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeIndex) return;
    const price = Number(quoteMinorInput);
    if (!Number.isInteger(price) || price <= 0) return;

    await props.onExecuteCommand({
      actionName: `Update ${activeIndex.code} Quote`,
      endpoint: `/api/v1/trading/indices/${activeIndex.id}/quote`,
      method: "POST",
      body: {
        latestPriceMinor: price,
        expectedVersion: activeIndex.version,
      },
      idempotencyKey: `quote-${activeIndex.id}-${activeIndex.version}`,
    });
  }

  async function handleCreateTrade(e: React.FormEvent) {
    e.preventDefault();
    if (!activeContract) return;
    const baseMs = new Date(props.workspace.simulatedNow).getTime();
    const wStart = new Date(baseMs + 24 * 3_600_000).toISOString();
    const wEnd = new Date(baseMs + 30 * 3_600_000).toISOString();

    await props.onExecuteCommand({
      actionName: "Create Physical Trade",
      endpoint: "/api/v1/trading/trades",
      method: "POST",
      body: {
        contractId: activeContract.id,
        quantity: tradeQty,
        deliveryWindowStart: wStart,
        deliveryWindowEnd: wEnd,
      },
      idempotencyKey: `trd-create-${Date.now()}`,
    });
  }

  async function handleReviewTrade(
    trade: TradeRow,
    decision: "APPROVE" | "REJECT"
  ) {
    await props.onExecuteCommand({
      actionName: `Trade ${decision}`,
      endpoint: `/api/v1/trading/trades/${trade.id}/review`,
      method: "POST",
      body: {
        decision,
        expectedVersion: trade.version,
        ...(decision === "REJECT"
          ? { rejectionReason: tradeRejectReason }
          : {}),
      },
      idempotencyKey: `trd-rev-${trade.id}-${decision}-${trade.version}`,
    });
  }

  async function handleAllocateSchedule(trade: TradeRow) {
    let sourceEntityType: "OIL_TANK" | "GAS_STREAM" | "POWER_UNIT";
    let sourceEntityId: string | undefined;

    if (trade.commodity === "OIL") {
      sourceEntityType = "OIL_TANK";
      sourceEntityId = props.oilTanks[0]?.id;
    } else if (trade.commodity === "GAS") {
      sourceEntityType = "GAS_STREAM";
      sourceEntityId = props.gasStreams[0]?.id;
    } else {
      sourceEntityType = "POWER_UNIT";
      sourceEntityId = props.powerUnits[0]?.id;
    }

    if (!sourceEntityId) return;

    await props.onExecuteCommand({
      actionName: "Allocate Physical Schedule",
      endpoint: "/api/v1/schedules",
      method: "POST",
      body: {
        tradeId: trade.id,
        sourceEntityType,
        sourceEntityId,
        scheduledQuantity: trade.quantity,
        expectedTradeVersion: trade.version,
      },
      idempotencyKey: `sch-alloc-${trade.id}-${trade.version}`,
    });
  }

  async function handleDeliverSchedule(sched: ScheduleRow) {
    await props.onExecuteCommand({
      actionName: "Deliver Schedule & Settle Physical Inventory",
      endpoint: `/api/v1/schedules/${sched.id}/deliver`,
      method: "POST",
      body: {
        deliveredQuantity: deliverQtyInput,
        expectedVersion: sched.version,
      },
      idempotencyKey: `sch-del-${sched.id}-${sched.version}`,
    });
  }

  return (
    <section className="rounded-lg border border-border bg-surface p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-primary">
            Stage 8 — Vertical Slice 3: Energy Trading &amp; Concurrent Scheduling
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            Integer minor currency units (ISO 4217), SoD + financial authority
            limits, <code className="font-mono">SELECT ... FOR UPDATE</code>{" "}
            allocation, and physical delivery deviation tracking.
          </p>
        </div>
      </div>

      {/* Counterparties & Market Indices */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 text-xs">
        <div className="rounded border border-border p-4 lg:col-span-6 space-y-2">
          <h3 className="font-semibold uppercase tracking-wide text-ink-secondary">
            Counterparty Credit Exposure
          </h3>
          <div className="space-y-2 font-mono">
            {props.counterparties.map((cp) => (
              <div
                key={cp.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded bg-surface-muted/60 px-3 py-2"
              >
                <span className="font-semibold text-ink-primary">
                  {cp.code} · {cp.name}
                </span>
                <span
                  className="tabular-nums text-ink-secondary"
                  data-testid={`cp-exposure-${cp.code}`}
                >
                  {fmtMinor(cp.creditExposureMinor)} /{" "}
                  {fmtMinor(cp.creditLimitMinor)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleUpdateQuote}
          className="rounded border border-border p-4 lg:col-span-6 space-y-3"
        >
          <h3 className="font-semibold uppercase tracking-wide text-ink-secondary">
            Simulated Market Indices (Admin)
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="market-index-select"
                className="block font-medium text-ink-secondary"
              >
                Index
              </label>
              <select
                id="market-index-select"
                value={activeIndex?.id ?? ""}
                onChange={(e) => setSelectedIndexId(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
              >
                {props.marketIndices.map((idx) => (
                  <option key={idx.id} value={idx.id}>
                    {idx.code} ({fmtMinor(idx.latestPriceMinor, idx.currency)}/
                    {idx.unit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="market-quote-minor"
                className="block font-medium text-ink-secondary"
              >
                New Price (Minor Units / Cents)
              </label>
              <input
                id="market-quote-minor"
                type="number"
                min={1}
                value={quoteMinorInput}
                onChange={(e) => setQuoteMinorInput(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-surface px-2.5 py-1.5 font-mono tabular-nums text-ink-primary"
              />
            </div>
          </div>
          <button
            type="submit"
            data-testid="quote-update-btn"
            disabled={props.busyAction !== null}
            className="rounded border border-border bg-surface-muted px-3 py-1 font-medium text-ink-primary hover:bg-border/40 disabled:opacity-50"
          >
            Update Index Quote
          </button>
        </form>
      </div>

      {/* Create Trade Form */}
      <form
        onSubmit={handleCreateTrade}
        className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface-muted/50 p-4 md:grid-cols-12 text-xs"
      >
        <div className="md:col-span-5">
          <label
            htmlFor="trade-contract-select"
            className="block font-medium text-ink-secondary"
          >
            Active Contract
          </label>
          <select
            id="trade-contract-select"
            data-testid="trade-contract-select"
            value={activeContract?.id ?? ""}
            onChange={(e) => setSelectedContractId(e.target.value)}
            className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
          >
            {props.contracts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.contractNumber} · {c.commodity} {c.side} ({c.pricingModel},{" "}
                {c.quantityUnit})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <label
            htmlFor="trade-qty-input"
            className="block font-medium text-ink-secondary"
          >
            Quantity ({activeContract?.quantityUnit ?? "unit"})
          </label>
          <input
            id="trade-qty-input"
            data-testid="trade-qty-input"
            type="text"
            value={tradeQty}
            onChange={(e) => setTradeQty(e.target.value)}
            className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono tabular-nums text-ink-primary"
          />
        </div>

        <div className="md:col-span-4 flex items-end justify-between gap-2">
          <div className="flex-1">
            <label
              htmlFor="trade-reject-input"
              className="block font-medium text-ink-secondary"
            >
              Rejection Reason (if rejecting)
            </label>
            <input
              id="trade-reject-input"
              type="text"
              value={tradeRejectReason}
              onChange={(e) => setTradeRejectReason(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-ink-primary"
            />
          </div>
          <button
            type="submit"
            data-testid="create-trade-btn"
            disabled={props.busyAction !== null}
            className="rounded-md bg-brand-primary px-4 py-1.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
          >
            Create Trade
          </button>
        </div>
      </form>

      {/* Trades Table */}
      <div className="overflow-x-auto rounded border border-border">
        <table className="w-full text-left text-xs" data-testid="trades-table">
          <thead className="bg-surface-muted text-ink-secondary">
            <tr>
              <th className="px-3 py-2 font-medium">Trade</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Quantity</th>
              <th className="px-3 py-2 font-medium">Unit Price</th>
              <th className="px-3 py-2 font-medium">Notional</th>
              <th className="px-3 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border font-mono">
            {props.trades.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-3 text-center text-ink-muted">
                  No trades executed in this epoch yet.
                </td>
              </tr>
            ) : (
              props.trades.map((tr) => (
                <tr key={tr.id}>
                  <td className="px-3 py-2 text-ink-primary">
                    {tr.tradeNumber} (v{tr.version}) · {tr.commodity}
                  </td>
                  <td className="px-3 py-2 font-semibold">{tr.status}</td>
                  <td className="px-3 py-2 tabular-nums">
                    {tr.quantity} {tr.quantityUnit}
                  </td>
                  <td className="px-3 py-2 tabular-nums">
                    {fmtMinor(tr.unitPriceMinor, tr.currency)}
                  </td>
                  <td className="px-3 py-2 tabular-nums">
                    {fmtMinor(tr.notionalMinor, tr.currency)}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1.5">
                      {tr.status === "PENDING_APPROVAL" ? (
                        <>
                          <button
                            type="button"
                            data-testid="trade-approve-btn"
                            onClick={() => handleReviewTrade(tr, "APPROVE")}
                            disabled={props.busyAction !== null}
                            className="rounded border border-semantic-ok/40 bg-emerald-50 px-2 py-0.5 text-semantic-ok hover:bg-emerald-100 disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            data-testid="trade-reject-btn"
                            onClick={() => handleReviewTrade(tr, "REJECT")}
                            disabled={props.busyAction !== null}
                            className="rounded border border-semantic-danger/40 bg-red-50 px-2 py-0.5 text-semantic-danger hover:bg-red-100 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </>
                      ) : null}
                      {tr.status === "CONFIRMED" ? (
                        <button
                          type="button"
                          data-testid="allocate-schedule-btn"
                          onClick={() => handleAllocateSchedule(tr)}
                          disabled={props.busyAction !== null}
                          className="rounded bg-brand-primary px-2.5 py-0.5 text-white hover:bg-brand-hover disabled:opacity-50"
                        >
                          Allocate Schedule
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

      {/* Schedules & Physical Delivery */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <h3 className="font-semibold uppercase tracking-wide text-ink-secondary">
            Physical Schedules &amp; Delivery Deviations
          </h3>
          <div className="flex items-center gap-2">
            <label
              htmlFor="deliver-qty-input"
              className="font-medium text-ink-secondary"
            >
              Delivered Qty:
            </label>
            <input
              id="deliver-qty-input"
              data-testid="deliver-qty-input"
              type="text"
              value={deliverQtyInput}
              onChange={(e) => setDeliverQtyInput(e.target.value)}
              className="w-28 rounded border border-border bg-surface px-2 py-1 font-mono tabular-nums text-ink-primary"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded border border-border">
          <table
            className="w-full text-left text-xs"
            data-testid="schedules-table"
          >
            <thead className="bg-surface-muted text-ink-secondary">
              <tr>
                <th className="px-3 py-2 font-medium">Schedule</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Scheduled</th>
                <th className="px-3 py-2 font-medium">Delivered</th>
                <th className="px-3 py-2 font-medium">Deviation</th>
                <th className="px-3 py-2 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono">
              {props.schedules.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-3 text-center text-ink-muted"
                  >
                    No schedules allocated yet.
                  </td>
                </tr>
              ) : (
                props.schedules.map((sch) => (
                  <tr key={sch.id}>
                    <td className="px-3 py-2 text-ink-primary">
                      {sch.scheduleNumber} · {sch.sourceEntityType}
                    </td>
                    <td className="px-3 py-2 font-semibold">{sch.status}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {sch.scheduledQuantity} {sch.quantityUnit}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {sch.deliveredQuantity} {sch.quantityUnit}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {sch.deviationQuantity} {sch.quantityUnit}
                    </td>
                    <td className="px-3 py-2">
                      {sch.status === "SCHEDULED" ? (
                        <button
                          type="button"
                          data-testid="deliver-schedule-btn"
                          onClick={() => handleDeliverSchedule(sch)}
                          disabled={props.busyAction !== null}
                          className="rounded border border-semantic-ok/40 bg-emerald-50 px-2.5 py-0.5 text-semantic-ok hover:bg-emerald-100 disabled:opacity-50"
                        >
                          Deliver (Admin)
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}