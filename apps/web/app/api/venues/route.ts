
// /api/venues — the shared venue catalog.
//
//   GET  → 200 { venues: [...] }   |   400 bad filter
//          filters: ?type= &study= &food= &wifi= &outlets= &maxNoise= &q= &limit=
//   POST → 201 { venue }           |   400 validation   |   409 duplicate
//
// Venues belong to no one, so these queries are NOT filtered by user. Each
// handler still asks who is calling, so real auth (Week 8) covers them too.
// Spec: docs/specs/venues/catalog.md

import { currentUserId } from "@project/auth";
import { CreateVenue, ListVenuesQuery, createVenue, listVenues } from "@project/domain";
import { apiError, mapError, readJson } from "@/lib/api-error";

export const dynamic = "force-dynamic";

// List venues, optionally filtered.
export async function GET(request: Request) {
  try {
    // 1. Require an authenticated user.
    const userId = await currentUserId();

    if (!userId) {
      return apiError(401, "UNAUTHENTICATED", "Sign in first");
    }

    // 2. Turn "?study=true&wifi=true" into { study: "true", wifi: "true" } and
    //    validate it. Query strings are always text; the schema converts them.
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const parsed = ListVenuesQuery.safeParse(query);
    if (!parsed.success) {
      return apiError(400, "VALIDATION", parsed.error.issues[0].message);
    }

    // 3. Query
    return Response.json({ venues: await listVenues(parsed.data) });
  } catch (err) {
    return mapError(err);
  }
}

// Add a venue to the catalog (with its study profile, if one is sent).
export async function POST(request: Request) {
  try {
    // 1. Require an authenticated user.
    const userId = await currentUserId();

    if (!userId) {
      return apiError(401, "UNAUTHENTICATED", "Sign in first");
    }

    // 2. Parse the body
    const json = await readJson(request);
    if ("failed" in json) return json.failed;

    // 3. Validate
    const parsed = CreateVenue.safeParse(json.body);
    if (!parsed.success) {
      return apiError(400, "VALIDATION", parsed.error.issues[0].message);
    }

    // 4. Act. 201 = "created".
    return Response.json({ venue: await createVenue(parsed.data) }, { status: 201 });
  } catch (err) {
    // 5. Map errors. The database refuses a second venue with the same
    //    externalPlaceId (unique column); mapError turns that into a 409
    //    with this message.
    return mapError(err, "A venue with that externalPlaceId already exists.");
  }
}
