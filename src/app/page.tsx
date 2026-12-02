import { HealthCheckBadge } from "@/components/HealthCheckBadge";

export default function HomePage() {
  return (
    <div className="space-y-8">
      <section className="rounded-lg border border-border bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-primary">
              Stage 5 — Development Foundation
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-ink-primary">
              Enterprise Energy Simulation &amp; QA System Under Test
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Hesperia Energy &amp; Trading is an integrated simulation spanning Oil, Gas,
              Power Generation, Asset Management, and Energy Trading, paired with a
              transversal QA Lab. This foundation build establishes durable PostgreSQL
              persistence, strict TypeScript domain boundaries, and verified industrial and
              currency precision rules.
            </p>
          </div>
        </div>
      </section>

      <HealthCheckBadge />

      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-lg border border-border bg-surface p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-primary">
            Implemented in Current Build
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-ink-secondary">
            <li className="flex items-start gap-2">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-semantic-ok" />
              <span>
                Next.js 16.5 App Router, React 19, strict TypeScript 6, and Light Precision
                design tokens.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-semantic-ok" />
              <span>
                PostgreSQL 16 (Neon) connection pool &amp; Drizzle ORM entrypoint with live{" "}
                <code className="font-mono text-xs text-ink-primary">GET /api/health</code>{" "}
                probe.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-semantic-ok" />
              <span>
                Pure <code className="font-mono text-xs text-ink-primary">precision-kernel</code>{" "}
                for ISO 4217 integer minor currency units and Spec 15/17 industrial conversions
                (covered by Vitest unit tests).
              </span>
            </li>
          </ul>
        </div>

        <div className="rounded-lg border border-border bg-surface p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-primary">
            Next Delivery — Vertical Slice 1 (Planned)
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-ink-secondary">
            <li className="flex items-start gap-2">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-semantic-info" />
              <span>
                Isolated per-visitor workspaces with 12-month historical baseline &amp;
                RBAC-protected reset.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-semantic-info" />
              <span>
                Server-side session, persona switching, Separation of Duties (SoD), and dual
                append-only audit trail.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-semantic-info" />
              <span>
                Causal flow: Asset telemetry/alarm &rarr; Corrective work order &amp;
                availability event &rarr; Oil unit capacity impact &amp; QA Lab fault controls.
              </span>
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}