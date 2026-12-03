import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

export type HesperiaErrorCode =
  | "UNAUTHENTICATED"
  | "INVALID_SESSION"
  | "FORBIDDEN_RBAC"
  | "SOD_VIOLATION"
  | "APPROVAL_LIMIT_EXCEEDED"
  | "NOT_FOUND"
  | "VERSION_CONFLICT"
  | "IDEMPOTENCY_CONFLICT"
  | "STATE_CONFLICT"
  | "VALIDATION_ERROR"
  | "QA_INJECTED_FAULT"
  | "INTERNAL_ERROR";

export class HesperiaAppError extends Error {
  readonly status: number;
  readonly code: HesperiaErrorCode;
  readonly details?: unknown;
  readonly qaInjectedFault: boolean;

  constructor(params: {
    status: number;
    code: HesperiaErrorCode;
    message: string;
    details?: unknown;
    qaInjectedFault?: boolean;
  }) {
    super(params.message);
    this.name = "HesperiaAppError";
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    this.qaInjectedFault = params.qaInjectedFault ?? false;
  }
}

export type ResponseMeta = {
  correlationId: string;
  workspaceId?: string;
  resetEpoch?: number;
  simulatedAt?: string;
  recordedAt: string;
  qaInjectedFault: boolean;
  replayedIdempotency?: boolean;
};

export type SuccessEnvelope<T> = {
  data: T;
  meta: ResponseMeta;
};

export type ErrorEnvelope = {
  error: {
    code: HesperiaErrorCode;
    message: string;
    details?: unknown;
  };
  meta: ResponseMeta;
};

function sortJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonValue);
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    const sorted: Record<string, unknown> = {};
    for (const [k, v] of entries) {
      sorted[k] = sortJsonValue(v);
    }
    return sorted;
  }
  return value;
}

export function computeCanonicalRequestHash(
  route: string,
  payload: unknown
): string {
  const canonical = JSON.stringify({
    route,
    payload: sortJsonValue(payload ?? null),
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function buildResponseHeaders(params: {
  correlationId: string;
  qaInjectedFault: boolean;
}): Record<string, string> {
  return {
    "Cache-Control": "no-store",
    "X-Hesperia-Correlation-Id": params.correlationId,
    "X-Hesperia-QA-Injected": params.qaInjectedFault ? "true" : "false",
  };
}

export function buildSuccessResponse<T>(params: {
  status?: number;
  data: T;
  meta: ResponseMeta;
}): NextResponse<SuccessEnvelope<T>> {
  return NextResponse.json(
    {
      data: params.data,
      meta: params.meta,
    },
    {
      status: params.status ?? 200,
      headers: buildResponseHeaders({
        correlationId: params.meta.correlationId,
        qaInjectedFault: params.meta.qaInjectedFault,
      }),
    }
  );
}

export function buildErrorResponse(params: {
  status: number;
  code: HesperiaErrorCode;
  message: string;
  details?: unknown;
  meta: ResponseMeta;
}): NextResponse<ErrorEnvelope> {
  return NextResponse.json(
    {
      error: {
        code: params.code,
        message: params.message,
        ...(params.details !== undefined ? { details: params.details } : {}),
      },
      meta: params.meta,
    },
    {
      status: params.status,
      headers: buildResponseHeaders({
        correlationId: params.meta.correlationId,
        qaInjectedFault: params.meta.qaInjectedFault,
      }),
    }
  );
}