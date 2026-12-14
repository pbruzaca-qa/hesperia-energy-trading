import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  __hesperisPgPool?: Pool;
  __hesperisTestPgPool?: Pool;
};

export function getPgPool(): Pool {
  if (!globalForDb.__hesperisPgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not configured.");
    }

    globalForDb.__hesperisPgPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return globalForDb.__hesperisPgPool;
}

export function getDb() {
  return drizzle(getPgPool(), { schema });
}

export function getTestPgPool(): Pool {
  if (!globalForDb.__hesperisTestPgPool) {
    const connectionString = process.env.TEST_DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        "TEST_DATABASE_URL environment variable is not configured."
      );
    }

    globalForDb.__hesperisTestPgPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return globalForDb.__hesperisTestPgPool;
}

export function getTestDb() {
  return drizzle(getTestPgPool(), { schema });
}

export type HesperisDb = ReturnType<typeof getDb>;
export type HesperisTransaction = Parameters<
  Parameters<HesperisDb["transaction"]>[0]
>[0];
export type HesperisDbExecutor = HesperisDb | HesperisTransaction;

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