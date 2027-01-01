
import { currentUserId } from "@project/auth";
import {
  CreateItinerary,
  createItinerary,
  listItineraries,
} from "@project/domain";
import {
  resolveUserId,
  serverError,
  validationError,
  type UserIdResolver,
} from "../study-request/route-utils";
import { logItineraryRequest } from "./request-log";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  _context: unknown,
  resolve: UserIdResolver = currentUserId,
) {
  return logItineraryRequest(request, () => listForUser(resolve));
}

async function listForUser(resolve: UserIdResolver) {
  const identity = await resolveUserId(resolve);
  if (identity instanceof Response) return identity;

  try {
    const itineraries = await listItineraries(identity);
    return Response.json({ itineraries });
  } catch {
    return serverError();
  }
}

export async function POST(
  request: Request,
  _context: unknown,
  resolve: UserIdResolver = currentUserId,
) {
  return logItineraryRequest(request, () => createForUser(request, resolve));
}

async function createForUser(request: Request, resolve: UserIdResolver) {
  const identity = await resolveUserId(resolve);
  if (identity instanceof Response) return identity;

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return validationError("Body must be valid JSON");
  }

  const parsed = CreateItinerary.safeParse(body);

  if (!parsed.success) {
    return validationError(
      parsed.error.issues[0]?.message ?? "Invalid request",
    );
  }

  try {
    const result = await createItinerary(
      identity,
      parsed.data.requestId,
    );

    if (result.kind === "not-found") {
      return Response.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Study request not found",
          },
        },
        { status: 404 },
      );
    }

    if (result.kind === "already-exists") {
      return Response.json(
        {
          error: {
            code: "CONFLICT",
            message: "An itinerary already exists for this study request",
          },
        },
        { status: 409 },
      );
    }

    return Response.json(
      { itinerary: result.itinerary },
      { status: 201 },
    );
  } catch {
    return serverError();
  }
}
