import { and, gte, inArray, lt, sql } from "drizzle-orm";
import type { HesperiaDb } from "@/db";
import { workspaces } from "@/db/schema";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_IP_BOOTSTRAPS_PER_WINDOW = 20;
const MAX_GLOBAL_WORKSPACES_PER_WINDOW = 250;
const WORKSPACE_TTL_DAYS = 7;
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
const CLEANUP_BATCH_LIMIT = 20;

const ipBuckets = new Map<string, number[]>();
let lastCleanupAttemptAt = 0;

function isProductionGuardEnabled(): boolean {
  return (
    process.env.VERCEL === "1" ||
    process.env.ENABLE_BOOTSTRAP_RATE_LIMIT === "true"
  );
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const firstForwarded = forwarded?.split(",")[0]?.trim();
  if (firstForwarded) {
    return firstForwarded;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return "unknown";
}

function checkInMemoryIpLimit(clientIp: string, nowMs: number): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const cutoff = nowMs - WINDOW_MS;

  if (ipBuckets.size > 500) {
    for (const [key, stamps] of ipBuckets.entries()) {
      const fresh = stamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        ipBuckets.delete(key);
      } else {
        ipBuckets.set(key, fresh);
      }
    }
  }

  const existing = (ipBuckets.get(clientIp) ?? []).filter((ts) => ts > cutoff);
  if (existing.length >= MAX_IP_BOOTSTRAPS_PER_WINDOW) {
    const oldest = existing[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + WINDOW_MS - nowMs) / 1000)
    );
    ipBuckets.set(clientIp, existing);
    return { allowed: false, retryAfterSeconds };
  }

  existing.push(nowMs);
  ipBuckets.set(clientIp, existing);
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function enforceBootstrapRateLimit(
  db: HesperiaDb,
  request: Request
): Promise<{
  allowed: boolean;
  retryAfterSeconds: number;
  reason?: string;
}> {
  if (!isProductionGuardEnabled()) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const nowMs = Date.now();
  const clientIp = extractClientIp(request);

  if (clientIp !== "unknown") {
    const ipResult = checkInMemoryIpLimit(clientIp, nowMs);
    if (!ipResult.allowed) {
      return {
        allowed: false,
        retryAfterSeconds: ipResult.retryAfterSeconds,
        reason: "Too many workspace bootstrap requests from this client IP.",
      };
    }
  }

  const windowStart = new Date(nowMs - WINDOW_MS);
  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(workspaces)
    .where(gte(workspaces.createdAt, windowStart));

  if ((countRow?.total ?? 0) >= MAX_GLOBAL_WORKSPACES_PER_WINDOW) {
    return {
      allowed: false,
      retryAfterSeconds: 300,
      reason: "Global workspace provisioning capacity limit reached temporarily.",
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export async function purgeExpiredWorkspaces(
  db: HesperiaDb,
  ttlDays: number = WORKSPACE_TTL_DAYS
): Promise<number> {
  const cutoff = new Date(Date.now() - ttlDays * 24 * 60 * 60 * 1000);

  const staleRows = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(
      and(
        lt(workspaces.updatedAt, cutoff),
        sql`NOT EXISTS (
          SELECT 1
          FROM sessions s
          WHERE s.workspace_id = ${workspaces.id}
            AND s.expires_at >= NOW()
        )`
      )
    )
    .limit(CLEANUP_BATCH_LIMIT);

  if (staleRows.length === 0) {
    return 0;
  }

  const ids = staleRows.map((row) => row.id);
  const deleted = await db
    .delete(workspaces)
    .where(inArray(workspaces.id, ids))
    .returning({ id: workspaces.id });

  return deleted.length;
}

export async function maybePurgeExpiredWorkspaces(
  db: HesperiaDb
): Promise<number> {
  const shouldRun =
    process.env.VERCEL === "1" ||
    process.env.ENABLE_WORKSPACE_TTL_CLEANUP === "true";

  if (!shouldRun) {
    return 0;
  }

  const nowMs = Date.now();
  if (nowMs - lastCleanupAttemptAt < CLEANUP_INTERVAL_MS) {
    return 0;
  }
  lastCleanupAttemptAt = nowMs;

  try {
    return await purgeExpiredWorkspaces(db);
  } catch (err) {
    console.warn("Opportunistic expired workspace cleanup skipped:", err);
    return 0;
  }
}