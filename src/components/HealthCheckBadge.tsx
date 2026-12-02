"use client";

import { useState } from "react";

type HealthResponse = {
  status: "ok" | "degraded";
  service: string;
  database: "connected" | "unavailable";
  latencyMs: number;
  recordedAt: string;
};

export function HealthCheckBadge() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<HealthResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function runHealthProbe() {
    setLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/health", { cache: "no-store" });
      const payload = (await response.json()) as HealthResponse;
      setResult(payload);
    } catch {
      setErrorMessage("Failed to reach /api/health endpoint.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-secondary">
            Live Infrastructure Probe
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Executes <code className="font-mono text-ink-primary">GET /api/health</code>{" "}
            against the configured Neon PostgreSQL 16 database.
          </p>
        </div>

        <button
          type="button"
          onClick={runHealthProbe}
          disabled={loading}
          className="rounded-md bg-brand-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Checking..." : "Check Database Health"}
        </button>
      </div>

      {errorMessage ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-semantic-danger/30 bg-red-50 px-3 py-2 text-sm text-semantic-danger"
        >
          {errorMessage}
        </p>
      ) : null}

      {result ? (
        <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Service Status</dt>
            <dd
              className={`mt-1 font-mono font-semibold ${
                result.status === "ok" ? "text-semantic-ok" : "text-semantic-danger"
              }`}
            >
              {result.status.toUpperCase()}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">PostgreSQL</dt>
            <dd
              className={`mt-1 font-mono font-semibold ${
                result.database === "connected"
                  ? "text-semantic-ok"
                  : "text-semantic-danger"
              }`}
            >
              {result.database}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Latency</dt>
            <dd className="mt-1 font-mono tabular-nums text-ink-primary">
              {result.latencyMs} ms
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Recorded At (UTC)</dt>
            <dd className="mt-1 font-mono text-xs text-ink-secondary">
              {result.recordedAt}
            </dd>
          </div>
        </dl>
      ) : null}
    </div>
  );
}