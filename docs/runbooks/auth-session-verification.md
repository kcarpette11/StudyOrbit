# Verify GitHub sessions with two accounts

**Use when:** a change touches sign-in, sessions or per-user data, and you
need to show that a session survives a reload, sign-out ends it, a forged
cookie is rejected, and one account cannot reach another's data.
**Last drilled:** 2026-12-10 at `a66da96`, steps 1–3 only (one GitHub
account available). Steps 4–6 have not been run.

## Before you start

- Two GitHub test accounts, A and B. Check now that both can sign in to
  GitHub.
- A GitHub OAuth app with the callback URL
  `http://localhost:3000/api/auth/callback/github`. Its client ID and secret
  go in `apps/web/.env.local` as `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`,
  with `AUTH_SECRET` set. Check now that A can sign in, not at step 1.
- `pnpm dev` running against the local database.
- Two browser profiles, one per account, so each keeps its own cookies.
- Blast radius: local only. The drill adds preferences for A and B and one
  itinerary for A to the local database.

## Steps

1. In A's profile, sign in as A. Open `/api/auth/session` and confirm it
   names A. Reload and confirm it still names A.
2. Sign out as A. Open `/api/auth/session` and confirm it returns `null`.
   Open `/api/preferences` and confirm HTTP 401.
3. Sign in as A again. In the browser's developer tools, change one
   character of the `authjs.session-token` cookie. Reload `/api/preferences`
   and confirm HTTP 401. Delete the altered cookie and sign in again. Without
   developer tools, send a made-up token instead:
   `curl -b "authjs.session-token=$(uuidgen)" localhost:3000/api/preferences`
   should return 401.
4. In B's profile, sign in as B. Give A and B different commute limits on the
   Preferences page. In each profile, open `/api/preferences` and confirm it
   shows that account's own `maxCommuteMin`. Change A's value and confirm B's
   stays the same.
5. As A, plan a study day and save it. Open `/api/itineraries` and copy the
   `id` of the saved itinerary.
6. In B's profile, open `/api/itineraries/<A's id>`. Confirm HTTP 404 with
   error code `NOT_FOUND`: not 403, and none of A's data. In A's profile, open
   the same URL and confirm HTTP 200.
7. Record pass or fail for each step, with the date, the environment and the
   commit tested. Keep session cookies, tokens and personal account details
   out of the record.

## Verify it worked

- Steps 1–6 all passed, recorded as step 7 describes.
- Update **Last drilled** above with the date and commit, in the PR that ran
  the drill.

## If this didn't work

- Sign-in fails before step 1: the OAuth callback URL or the `.env.local`
  keys are wrong. Fix the setup and start again from step 1.
- Any later step fails: stop. That is a session or data-scoping bug, not a
  problem with the drill. Do not merge the change under test. Open an issue
  with the failed step and the HTTP status you got.

## Related

- Spec: `docs/specs/auth.md`
- Postmortem: none
