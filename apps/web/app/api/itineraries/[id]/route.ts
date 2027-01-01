
import { currentUserId } from "@project/auth";
import { deleteItinerary, findItinerary } from "@project/domain";
import {
  resolveUserId,
  serverError,
  type UserIdResolver,
} from "../../study-request/route-utils";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(
  _request: Request,
  context: RouteContext,
  resolve: UserIdResolver = currentUserId,
) {
  const identity = await resolveUserId(resolve);
  if (identity instanceof Response) return identity;

  try {
    const { id } = await context.params;
    const itinerary = await findItinerary(identity, id);

    if (!itinerary) {
      return Response.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Itinerary not found",
          },
        },
        { status: 404 },
      );
    }

    return Response.json({ itinerary });
  } catch {
    return serverError();
  }
}


export async function DELETE(
  _request: Request,
  context: RouteContext,
  resolve: UserIdResolver = currentUserId,
) {
  const identity = await resolveUserId(resolve);
  if (identity instanceof Response) return identity;

  try {
    const { id } = await context.params;
    const result = await deleteItinerary(identity, id);

    if (result.kind === "not-found") {
      return Response.json(
        { error: { code: "NOT_FOUND", message: "Itinerary not found" } },
        { status: 404 },
      );
    }

    return Response.json({ success: true });
  } catch {
    return serverError();
  }
}
