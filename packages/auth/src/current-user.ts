// The signed-in user, read from the Auth.js database session.
// Null when the request has no session.

import { auth } from "./auth";

export async function currentUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}
