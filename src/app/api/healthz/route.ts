import { NextResponse } from "next/server";
import { pingStorage } from "@/lib/rate-limit";
import { ensureShutdownHooks, isShuttingDown } from "@/lib/shutdown";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  ensureShutdownHooks();

  if (isShuttingDown()) {
    return NextResponse.json(
      {
        status: "draining",
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }

  const storage = await pingStorage();
  const payload = {
    status: storage.ok ? "ok" : "degraded",
    uptimeSeconds: Math.round(process.uptime()),
    storage,
    timestamp: new Date().toISOString(),
  };

  if (!storage.ok) {
    logger.error({ storage }, "Readiness check failed");
    return NextResponse.json(payload, { status: 503 });
  }

  return NextResponse.json(payload, { status: 200 });
}
