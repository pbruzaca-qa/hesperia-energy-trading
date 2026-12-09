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
    <aside
      aria-label="PostgreSQL Infrastructure Status"
      className="rounded-md border border-border bg-surface-muted/60 px-4 py-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-muted">
          <span className="font-mono font-medium uppercase tracking-wider text-ink-secondary">
            PostgreSQL Probe
          </span>
          <span>
            <code className="font-mono text-ink-secondary">GET /api/health</code>
          </span>
          {result ? (
            <span className="font-mono text-ink-secondary">
              status:{" "}
              <strong
                className={
                  result.status === "ok"
                    ? "text-semantic-ok"
                    : "text-semantic-danger"
                }
              >
                {result.status.toUpperCase()}
              </strong>{" "}
              · db:{" "}
              <strong
                className={
                  result.database === "connected"
                    ? "text-semantic-ok"
                    : "text-semantic-danger"
                }
              >
                {result.database}
              </strong>{" "}
              · {result.latencyMs} ms · {result.recordedAt}
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={runHealthProbe}
          disabled={loading}
          className="rounded border border-border bg-surface px-2.5 py-1 font-medium text-ink-secondary transition-colors hover:border-ink-muted/50 hover:text-ink-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Checking..." : "Check Database Health"}
        </button>
      </div>

      {errorMessage ? (
        <p
          role="alert"
          className="mt-2 rounded border border-semantic-danger/30 bg-red-50 px-2.5 py-1.5 text-xs text-semantic-danger"
        >
          {errorMessage}
        </p>
      ) : null}
    </aside>
  );
}