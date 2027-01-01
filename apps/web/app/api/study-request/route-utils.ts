import { currentUserId } from "@project/auth";

export type UserIdResolver = () => Promise<string | null>;

export const unauthenticated = () =>
  Response.json(
    { error: { code: "UNAUTHENTICATED", message: "Sign in first" } },
    { status: 401 },
  );

export const serverError = () =>
  Response.json(
    { error: { code: "SERVER_ERROR", message: "Something went wrong" } },
    { status: 500 },
  );

export const validationError = (message: string) =>
  Response.json({ error: { code: "VALIDATION", message } }, { status: 400 });

export async function resolveUserId(
  resolve: UserIdResolver = currentUserId,
): Promise<string | Response> {
  try {
    const userId = await resolve();
    return userId || unauthenticated();
  } catch {
    return serverError();
  }
}