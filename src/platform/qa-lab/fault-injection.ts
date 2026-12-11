import { eq } from "drizzle-orm";
import type { HesperiaDb } from "@/db";
import { qaFaultConfigs } from "@/db/schema";

export const EXEMPT_QA_FAULT_ROUTES = [
  "/api/v1/qa-lab/config",
  "/api/health",
] as const;

export const STALE_BALANCE_READ_ROUTES = [
  "/api/v1/workspace",
  "/api/v1/reports/overview",
] as const;

export const STALE_BALANCE_COMMAND_PREFIXES = [
  "/api/v1/oil/movements",
  "/api/v1/gas/movements",
  "/api/v1/trading/trades",
  "/api/v1/schedules",
  "/api/v1/finance/settlements",
  "/api/v1/finance/invoices",
  "/api/v1/finance/payments",
  "/api/v1/supply-chain/purchase-orders",
] as const;

export type InjectedHttpFaultStatus = 429 | 500 | 504;

export type QaFaultEvaluation = {
  shouldInjectHttpStatus: InjectedHttpFaultStatus | null;
  bypassClientValidation: boolean;
  disableIdempotency: boolean;
  staleBalanceSimulation: boolean;
  shouldSimulateStaleBalance: boolean;
  targetRoutePattern: string | null;
};

export function isQaFaultExemptRoute(route: string): boolean {
  const normalized = route.trim();
  return EXEMPT_QA_FAULT_ROUTES.some(
    (exempt) => normalized === exempt || normalized.startsWith(`${exempt}/`)
  );
}

export function isStaleBalanceReadRoute(route: string): boolean {
  const normalized = route.trim();
  return STALE_BALANCE_READ_ROUTES.some(
    (r) => normalized === r || normalized.startsWith(`${r}/`)
  );
}

export function isStaleBalanceCommandRoute(route: string): boolean {
  const normalized = route.trim();
  return STALE_BALANCE_COMMAND_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function computeDeterministicStaleBpd(currentAvailableBpd: string): string {
  return currentAvailableBpd === "47500.0000" ? "49000.0000" : "47500.0000";
}

export function computeDeterministicStaleExposureMinor(
  currentExposureMinor: number
): number {
  return currentExposureMinor > 0 ? 0 : 500_000;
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
      shouldSimulateStaleBalance: false,
      targetRoutePattern: null,
    };
  }

  const exempt = isQaFaultExemptRoute(route);
  let shouldInjectHttpStatus: InjectedHttpFaultStatus | null = null;

  if (
    !exempt &&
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
    shouldSimulateStaleBalance: !exempt && config.staleBalanceSimulation,
    targetRoutePattern: config.targetRoutePattern,
  };
}