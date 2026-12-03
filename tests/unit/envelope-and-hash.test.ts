import { describe, expect, it } from "vitest";
import {
  buildErrorResponse,
  buildSuccessResponse,
  computeCanonicalRequestHash,
} from "@/platform/http/envelope";
import { isQaFaultExemptRoute } from "@/platform/qa-lab/fault-injection";

describe("platform core: HTTP envelope, canonical hash & QA anti-lockout", () => {
  it("produces identical SHA-256 request hashes regardless of JSON key order", () => {
    const h1 = computeCanonicalRequestHash("/api/v1/work-orders", {
      assetId: "a1",
      priority: "CRITICAL",
      meta: { x: 1, y: 2 },
    });
    const h2 = computeCanonicalRequestHash("/api/v1/work-orders", {
      meta: { y: 2, x: 1 },
      priority: "CRITICAL",
      assetId: "a1",
    });
    const h3 = computeCanonicalRequestHash("/api/v1/work-orders", {
      assetId: "a1",
      priority: "HIGH",
      meta: { x: 1, y: 2 },
    });

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("exempts QA Lab config and health endpoints from HTTP fault injection", () => {
    expect(isQaFaultExemptRoute("/api/v1/qa-lab/config")).toBe(true);
    expect(isQaFaultExemptRoute("/api/health")).toBe(true);
    expect(isQaFaultExemptRoute("/api/v1/telemetry")).toBe(false);
    expect(isQaFaultExemptRoute("/api/v1/work-orders")).toBe(false);
  });

  it("sets mandatory correlation, cache-control, and QA injection headers", async () => {
    const okRes = buildSuccessResponse({
      status: 201,
      data: { ok: true },
      meta: {
        correlationId: "corr-123",
        recordedAt: "2026-12-03T12:00:00.000Z",
        qaInjectedFault: false,
      },
    });

    expect(okRes.status).toBe(201);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    expect(okRes.headers.get("X-Hesperia-Correlation-Id")).toBe("corr-123");
    expect(okRes.headers.get("X-Hesperia-QA-Injected")).toBe("false");

    const errRes = buildErrorResponse({
      status: 500,
      code: "QA_INJECTED_FAULT",
      message: "Simulated failure",
      meta: {
        correlationId: "corr-456",
        recordedAt: "2026-12-03T12:00:00.000Z",
        qaInjectedFault: true,
      },
    });

    expect(errRes.status).toBe(500);
    expect(errRes.headers.get("X-Hesperia-QA-Injected")).toBe("true");
  });
});