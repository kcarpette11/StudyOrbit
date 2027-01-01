// /api/preferences — the current user's study preferences (one set per user).
//
//   GET → 200 { preferences }   (the defaults if nothing is saved yet)
//   PUT → 200 { preferences }   |   400 VALIDATION   |   404 NOT_FOUND (no profile yet)
//
// This is the endpoint PreferencesForm talks to.
// PUT needs a profile to exist first (POST /api/me); without one it is a 404.
// Spec: docs/specs/preferences/edit.md

import { currentUserId } from "@project/auth";
import { SavePreferences, getPreferences, savePreferences } from "@project/domain";
import { log } from "@project/log";
import { apiError, mapError, readJson } from "@/lib/api-error";

// Never cache: the answer depends on who is asking.
export const dynamic = "force-dynamic";

// Read my preferences. Does not write anything, even for a brand-new user.
export async function GET() {
  const started = performance.now();
  try {
    // 1. Identity
    const userId = await currentUserId();
    if (!userId) return apiError(401, "UNAUTHENTICATED", "Sign in first");
    // 2. Query, scoped to that user
    const preferences = await getPreferences(userId);
    // 3. One structured line per request: findable in App Insights by route.
    log.info(
      { route: "/api/preferences", method: "GET", userId, durationMs: Math.round(performance.now() - started) },
      "preferences read"
    );
    return Response.json({ preferences });
  } catch (err) {
    return mapError(err);
  }
}

// Replace my whole preference set. PUT (not PATCH) because the form always
// sends every field.
export async function PUT(request: Request) {
  const started = performance.now();
  try {
    // 1. Identity
    const userId = await currentUserId();
    if (!userId) return apiError(401, "UNAUTHENTICATED", "Sign in first");

    // 2. Parse the body; a body that isn't JSON is a 400, not a crash.
    const json = await readJson(request);
    if ("failed" in json) return json.failed;

    // 3. Validate. This message is what the form shows in its red box,
    //    e.g. "Max commute can't be more than 180 minutes."
    const parsed = SavePreferences.safeParse(json.body);
    if (!parsed.success) return apiError(400, "VALIDATION", parsed.error.issues[0].message);

    // 4. Act, then send back what was actually stored (tags come back sorted
    //    and de-duplicated), so the form can use it as its new baseline.
    const preferences = await savePreferences(userId, parsed.data);
    if (!preferences) {
      return apiError(404, "NOT_FOUND", "Create your profile first, then save preferences.");
    }
    log.info(
      { route: "/api/preferences", method: "PUT", userId, durationMs: Math.round(performance.now() - started) },
      "preferences saved"
    );
    return Response.json({ preferences });
  } catch (err) {
    // 5. Map errors
    return mapError(err);
  }
}