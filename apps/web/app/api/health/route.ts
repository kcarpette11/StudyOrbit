// Health check endpoint. Probes that the process is alive and the database
// is reachable. Called by Azure's load balancer probes in production (Week 10).

import { log } from "@project/log";
import { prisma } from "@project/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    log.debug({ route: "/api/health" }, "Database health check passed");
    return Response.json({ status: "ok", db: "ok" });
  } catch {
    return Response.json({ status: "ok", db: "error" }, { status: 503 });
  }
}