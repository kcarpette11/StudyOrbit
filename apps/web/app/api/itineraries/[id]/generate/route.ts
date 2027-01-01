import { currentUserId } from "@project/auth";
import { GenerateItineraryInput, generateItinerary } from "@project/domain";
import {
  resolveUserId,
  serverError,
  validationError,
  type UserIdResolver,
} from "../../../study-request/route-utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(
  request: Request,
  context: RouteContext,
  resolve: UserIdResolver = currentUserId,
) {
  const identity = await resolveUserId(resolve);
  if (identity instanceof Response) return identity;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return validationError("Body must be valid JSON");
  }

  const parsed = GenerateItineraryInput.safeParse(body);
  if (!parsed.success) {
    return validationError(parsed.error.issues[0]?.message ?? "Invalid plan input");
  }

  try {
    const { id } = await context.params;
    const result = await generateItinerary(identity, id, parsed.data);

    if (result.kind === "not-found") {
      return Response.json(
        { error: { code: "NOT_FOUND", message: "Itinerary not found" } },
        { status: 404 },
      );
    }
    if (result.kind === "invalid") {
      return validationError(result.message ?? "Unable to generate this itinerary with the selected options.");
    }

    return Response.json({ itinerary: result.itinerary, estimates: result.estimates });
  } catch {
    return serverError();
  }
}
