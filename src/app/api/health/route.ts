import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const correlationId = crypto.randomUUID();
  const dbHealth = await checkDatabaseHealth();
  const recordedAt = new Date().toISOString();

  const statusCode = dbHealth.ok ? 200 : 503;

  return NextResponse.json(
    {
      status: dbHealth.ok ? "ok" : "degraded",
      service: "hesperia-energy-trading",
      database: dbHealth.ok ? "connected" : "unavailable",
      latencyMs: dbHealth.latencyMs,
      recordedAt,
    },
    {
      status: statusCode,
      headers: {
        "Cache-Control": "no-store",
        "X-Hesperia-Correlation-Id": correlationId,
      },
    }
  );
}