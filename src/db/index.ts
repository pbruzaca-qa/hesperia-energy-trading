import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  __hesperiaPgPool?: Pool;
  __hesperiaTestPgPool?: Pool;
};

export function getPgPool(): Pool {
  if (!globalForDb.__hesperiaPgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not configured.");
    }

    globalForDb.__hesperiaPgPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return globalForDb.__hesperiaPgPool;
}

export function getDb() {
  return drizzle(getPgPool(), { schema });
}

export function getTestPgPool(): Pool {
  if (!globalForDb.__hesperiaTestPgPool) {
    const connectionString = process.env.TEST_DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        "TEST_DATABASE_URL environment variable is not configured."
      );
    }

    globalForDb.__hesperiaTestPgPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return globalForDb.__hesperiaTestPgPool;
}

export function getTestDb() {
  return drizzle(getTestPgPool(), { schema });
}

export type HesperiaDb = ReturnType<typeof getDb>;
export type HesperiaTransaction = Parameters<
  Parameters<HesperiaDb["transaction"]>[0]
>[0];
export type HesperiaDbExecutor = HesperiaDb | HesperiaTransaction;

export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  latencyMs: number;
}> {
  const startedAt = Date.now();
  try {
    await getPgPool().query("SELECT 1");
    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
    };
  }
}