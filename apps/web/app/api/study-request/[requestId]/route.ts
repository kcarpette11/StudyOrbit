import { currentUserId } from "@project/auth";
import {
  deleteStudyRequest,
  findStudyRequest,
  UpdateStudyRequest,
  updateStudyRequest,
} from "@project/domain";
import {
  resolveUserId,
  serverError,
  validationError,
  type UserIdResolver,
} from "../route-utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ requestId: string }> };

export async function GET(
  _request: Request,
  context: RouteContext,
  resolve: UserIdResolver = currentUserId,
) {
  const identity = await resolveUserId(resolve);
  if (identity instanceof Response) return identity;

  try {
    const { requestId } = await context.params;
    const studyRequest = await findStudyRequest(identity, requestId);
    if (!studyRequest) {
      return Response.json(
        { error: { code: "NOT_FOUND", message: "Study request not found" } },
        { status: 404 },
      );
    }
    return Response.json({ request: studyRequest });
  } catch {
    return serverError();
  }
}

export async function PATCH(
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

  const parsed = UpdateStudyRequest.safeParse(body);
  if (!parsed.success) {
    return validationError(parsed.error.issues[0]?.message ?? "Invalid request");
  }
  if (Object.keys(parsed.data).length === 0) {
    return validationError("At least one field must be provided");
  }

  try {
    const { requestId } = await context.params;
    const result = await updateStudyRequest(identity, requestId, parsed.data);
    if (result.kind === "not-found") {
      return Response.json(
        { error: { code: "NOT_FOUND", message: "Study request not found" } },
        { status: 404 },
      );
    }
    if (result.kind === "invalid") return validationError(result.message);
    return Response.json({ request: result.request });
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
    const { requestId } = await context.params;
    const result = await deleteStudyRequest(identity, requestId);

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

    return new Response(null, { status: 204 });
  } catch {
    return serverError();
  }
}
