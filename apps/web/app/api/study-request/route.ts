import { currentUserId } from "@project/auth";
import {
  CreateStudyRequest,
  createStudyRequest,
  listStudyRequests,
} from "@project/domain";
import {
  resolveUserId,
  serverError,
  validationError,
  type UserIdResolver,
} from "./route-utils";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  _context: unknown,
  resolve: UserIdResolver = currentUserId,
) {
  const identity = await resolveUserId(resolve);
  if (identity instanceof Response) return identity;

  try {
    const requests = await listStudyRequests(identity);
    return Response.json({ requests });
  } catch {
    return serverError();
  }
}

export async function POST(
  request: Request,
  _context: unknown,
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

  const parsed = CreateStudyRequest.safeParse(body);
  if (!parsed.success) {
    return validationError(parsed.error.issues[0]?.message ?? "Invalid request");
  }

  try {
    const created = await createStudyRequest(identity, parsed.data);
    return Response.json({ request: created }, { status: 201 });
  } catch {
    return serverError();
  }
}