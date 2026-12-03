import { HealthCheckBadge } from "@/components/HealthCheckBadge";
import { Slice1Workbench } from "@/components/Slice1Workbench";

export default function HomePage() {
  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-border bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-primary">
              Stage 6 — Vertical Slice 1 (Causal Operational &amp; QA Core)
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-ink-primary">
              Enterprise Energy Simulation &amp; QA System Under Test
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Integrated simulation connecting per-visitor isolated workspaces,
              DB-backed RBAC &amp; Separation of Duties, SCADA 4-state alarms,
              corrective work orders, causal oil capacity propagation, protected
              resets, and dual append-only audit trails.
            </p>
          </div>
        </div>
      </section>

      <Slice1Workbench />

      <HealthCheckBadge />
    </div>
  );
}