import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  __hesperiaPgPool?: Pool;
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

export type HesperiaDb = ReturnType<typeof getDb>;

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