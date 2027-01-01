// Shared helpers for route handlers.
//
// Every route returns errors in one shape: { error: { code, message } }.
// Raw errors and stack traces never reach a client.

import { log } from "@project/log";

export type ApiErrorCode =
  | "VALIDATION"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "UPSTREAM"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL";

export function apiError(status: number, code: ApiErrorCode, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

export async function readJson(request: Request): Promise<{ body: unknown } | { failed: Response }> {
  try {
    return { body: await request.json() };
  } catch {
    return { failed: apiError(400, "VALIDATION", "Request body must be JSON.") };
  }
}

export function mapError(err: unknown, conflictMessage = "That already exists.") {
  const prismaCode = (err as { code?: unknown } | null)?.code;
  if (prismaCode === "P2002") return apiError(409, "CONFLICT", conflictMessage);
  if (prismaCode === "P2025") return apiError(404, "NOT_FOUND", "Not found.");
  log.error({ err }, "unhandled route error");
  return apiError(500, "INTERNAL", "Something went wrong on our end. Try again.");
}
