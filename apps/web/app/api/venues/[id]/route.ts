// /api/venues/:id — one venue with its study profile.
//
//   GET → 200 { venue }   |   404 { error: { code: "NOT_FOUND", message } }
//
// The folder name [id] is how Next.js captures that part of the URL.
// Spec: docs/specs/venues/catalog.md
import { currentUserId } from "@project/auth";
import { getVenue } from "@project/domain";
import { apiError, mapError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

// In Next.js 15, `params` is a Promise, so it has to be awaited.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    // 1. Require an authenticated user
    const userId = await currentUserId();

    if (!userId) {
      return apiError(401, "UNAUTHENTICATED", "Sign in first");
    }
    const { id } = await params;

    // 2. Query. An id that doesn't exist is a normal 404, not an error.
    const venue = await getVenue(id);
    if (!venue) return apiError(404, "NOT_FOUND", "Venue not found.");

    return Response.json({ venue });
  } catch (err) {
    return mapError(err);
  }
}