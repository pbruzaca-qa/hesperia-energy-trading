import { eq } from "drizzle-orm";
import type { HesperiaDb } from "@/db";
import { qaFaultConfigs } from "@/db/schema";

export const EXEMPT_QA_FAULT_ROUTES = [
  "/api/v1/qa-lab/config",
  "/api/health",
] as const;

export type InjectedHttpFaultStatus = 429 | 500 | 504;

export type QaFaultEvaluation = {
  shouldInjectHttpStatus: InjectedHttpFaultStatus | null;
  bypassClientValidation: boolean;
  disableIdempotency: boolean;
  staleBalanceSimulation: boolean;
  targetRoutePattern: string | null;
};

export function isQaFaultExemptRoute(route: string): boolean {
  const normalized = route.trim();
  return EXEMPT_QA_FAULT_ROUTES.some(
    (exempt) => normalized === exempt || normalized.startsWith(`${exempt}/`)
  );
}

function matchesRoutePattern(route: string, pattern: string | null): boolean {
  if (!pattern || pattern.trim() === "") {
    return true;
  }
  return route.includes(pattern.trim());
}

export async function evaluateQaFaultConfig(
  db: HesperiaDb,
  workspaceId: string,
  route: string
): Promise<QaFaultEvaluation> {
  const [config] = await db
    .select()
    .from(qaFaultConfigs)
    .where(eq(qaFaultConfigs.workspaceId, workspaceId))
    .limit(1);

  if (!config) {
    return {
      shouldInjectHttpStatus: null,
      bypassClientValidation: false,
      disableIdempotency: false,
      staleBalanceSimulation: false,
      targetRoutePattern: null,
    };
  }

  let shouldInjectHttpStatus: InjectedHttpFaultStatus | null = null;
  if (
    !isQaFaultExemptRoute(route) &&
    (config.injectHttpStatus === 429 ||
      config.injectHttpStatus === 500 ||
      config.injectHttpStatus === 504) &&
    matchesRoutePattern(route, config.targetRoutePattern)
  ) {
    shouldInjectHttpStatus = config.injectHttpStatus;
  }

  return {
    shouldInjectHttpStatus,
    bypassClientValidation: config.bypassClientValidation,
    disableIdempotency: config.disableIdempotency,
    staleBalanceSimulation: config.staleBalanceSimulation,
    targetRoutePattern: config.targetRoutePattern,
  };
}