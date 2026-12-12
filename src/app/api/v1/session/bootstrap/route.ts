import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/db";
import {
  enforceBootstrapRateLimit,
  maybePurgeExpiredWorkspaces,
} from "@/platform/auth/bootstrap-guard";
import {
  bootstrapVisitorWorkspaceSession,
  buildSessionCookieHeader,
  isQaAutomationTokenAllowed,
} from "@/platform/auth/session";
import {
  buildErrorResponse,
  buildSuccessResponse,
  HesperiaAppError,
} from "@/platform/http/envelope";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const bootstrapSchema = z.object({
  isQaAutomation: z.boolean().optional(),
});

export async function POST(request: Request) {
  const correlationId =
    request.headers.get("X-Hesperia-Correlation-Id")?.trim() || randomUUID();

  const rawBody = await readJsonBody(request, true);
  const parsed = bootstrapSchema.safeParse(rawBody);

  if (!parsed.success) {
    return buildErrorResponse({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Invalid bootstrap request payload.",
      details: parsed.error.issues,
      meta: {
        correlationId,
        recordedAt: new Date().toISOString(),
        qaInjectedFault: false,
      },
    });
  }

  const wantsQaToken = Boolean(parsed.data.isQaAutomation);

  try {
    const db = getDb();
    const rateCheck = await enforceBootstrapRateLimit(db, request);

    if (!rateCheck.allowed) {
      const response = buildErrorResponse({
        status: 429,
        code: "RATE_LIMIT_EXCEEDED",
        message:
          rateCheck.reason ??
          "Too many workspace bootstrap attempts. Please wait and try again.",
        meta: {
          correlationId,
          recordedAt: new Date().toISOString(),
          qaInjectedFault: false,
        },
      });
      response.headers.set("Retry-After", String(rateCheck.retryAfterSeconds));
      return response;
    }

    const result = await bootstrapVisitorWorkspaceSession(db, {
      isQaAutomation: wantsQaToken,
      correlationId,
    });

    await maybePurgeExpiredWorkspaces(db);

    const response = buildSuccessResponse({
      status: 201,
      data: {
        workspaceId: result.workspaceId,
        sessionId: result.sessionId,
        resetEpoch: result.resetEpoch,
        simulatedNow: result.simulatedNow.toISOString(),
        summary: result.summary,
        ...(wantsQaToken && isQaAutomationTokenAllowed()
          ? { qaAutomationToken: result.rawToken }
          : {}),
      },
      meta: {
        correlationId,
        workspaceId: result.workspaceId,
        resetEpoch: result.resetEpoch,
        simulatedAt: result.simulatedNow.toISOString(),
        recordedAt: new Date().toISOString(),
        qaInjectedFault: false,
      },
    });

    response.headers.append("Set-Cookie", buildSessionCookieHeader(result.rawToken));
    return response;
  } catch (err) {
    if (err instanceof HesperiaAppError) {
      return buildErrorResponse({
        status: err.status,
        code: err.code,
        message: err.message,
        meta: {
          correlationId,
          recordedAt: new Date().toISOString(),
          qaInjectedFault: false,
        },
      });
    }

    return buildErrorResponse({
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Failed to bootstrap isolated workspace session.",
      meta: {
        correlationId,
        recordedAt: new Date().toISOString(),
        qaInjectedFault: false,
      },
    });
  }
}