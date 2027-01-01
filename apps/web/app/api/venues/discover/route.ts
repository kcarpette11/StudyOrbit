import { currentUserId } from "@project/auth";
import { DiscoverVenuesQuery } from "@project/domain";
import {
  OpenStreetMapLocationError,
  OpenStreetMapRequestError,
  searchOpenStreetMap,
} from "@/lib/openstreetmap";
import { apiError, mapError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

// GET /api/venues/discover
// Results come from OpenStreetMap; this endpoint does not persist provider data.
export async function GET(request: Request) {
  try {
    const userId = await currentUserId();
    if (!userId) {
      return apiError(401, "UNAUTHENTICATED", "Sign in first");
    }

    const query = Object.fromEntries(new URL(request.url).searchParams);
    const parsed = DiscoverVenuesQuery.safeParse(query);
    if (!parsed.success) {
      return apiError(400, "VALIDATION", parsed.error.issues[0].message);
    }

    const places = await searchOpenStreetMap(parsed.data);
    return Response.json({
      places,
      attribution: {
        provider: "OpenStreetMap",
        required: true,
        copyright: "© OpenStreetMap contributors",
        license: "Open Database License (ODbL)",
        attributionUrl: "https://www.openstreetmap.org/copyright",
      },
    });
  } catch (error) {
    if (error instanceof OpenStreetMapLocationError) {
      return apiError(404, "NOT_FOUND", error.message);
    }
    if (error instanceof OpenStreetMapRequestError) {
      if (error.status === 429 || error.status >= 500) {
        return apiError(
          503,
          "UPSTREAM",
          "The free place search service is busy right now. Please try again, or choose a smaller search radius.",
        );
      }
      return apiError(502, "UPSTREAM", "OpenStreetMap rejected the search request. Please try a simpler search.");
    }
    if (error instanceof Error && error.name === "TimeoutError") {
      return apiError(
        504,
        "UPSTREAM",
        "The free place search took too long. Try a smaller radius or a specific place type.",
      );
    }
    return mapError(error);
  }
}
