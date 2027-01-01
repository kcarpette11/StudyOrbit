---
type: infrastructure
---
# Identity — the auth subsystem

Who the current user is, and how every server entry learns it.

## Session-derived identity, only

`currentUserId()` reads the Auth.js database session and returns that user's
id, or `null` when the request has no session.

- Auth.js v5 + Prisma adapter, database sessions, GitHub and Google OAuth.
- Public surface: landing, /login, /api/health, /api/auth/*. Everything else
  gated; signed-out API calls get 401, pages redirect to /login.
- `/login` offers GitHub and Google through Server Actions. The layout
  header posts `signOut()` when a session exists.
- Google sign-in may link to an existing user only when Google's verified
  email matches that user's email. This preserves the existing user id and
  their StudyOrbit data; do not enable automatic linking for unverified providers.
- Identity comes from the session **only**. The client never supplies a user
  id — no header, no param, no dev-only bypass: dev signs in like prod.
- First sign-in creates the user (name/avatar from GitHub). The callback
  route is `app/api/auth/[...nextauth]/route.ts`.

## Data model — the adapter's tables

`packages/db/prisma/schema.prisma` carries what the Auth.js Prisma adapter
reads and writes, in the adapter's documented PostgreSQL shape, so the
adapter runs with no customization:

| Table | Key | Holds |
|---|---|---|
| `User` | `id` (any string; `demo-user` stays valid), unique `email` | The adapter's `name`, `emailVerified`, `image`, beside the app's profile fields |
| `Account` | primary key `(provider, providerAccountId)` | One OAuth link per provider account; a GitHub account links to at most one user |
| `Session` | unique `sessionToken` | Database sessions: the cookie carries the token, `expires` bounds it |
| `VerificationToken` | primary key `(identifier, token)` | One-time tokens for email providers; tied to no user |

- Deleting a `User` deletes its `Account` and `Session` rows (`ON DELETE CASCADE`).
- `User.name` is nullable because a provider may return no name. The column
  is the only thing that loosened: `POST /api/me` still requires a name
  (see [users/me](users/me.md)).
- The adapter's field names (`refresh_token`, `providerAccountId`, …) are
  its contract: no renames, no `@map`.
- Sign-in writes `Account` and `Session`. `VerificationToken` stays empty
  while only OAuth providers are configured.

## Constraints & decisions

- GitHub and Google are supported OAuth providers. Additional providers
  require an explicit review of their email-verification guarantees.
- No WebAuthn `Authenticator` table: passkeys are a second sign-in method,
  out of scope with the one-provider rule.
- The string `x-user-id` appears nowhere in code or tests.
- Roles/admin, account deletion + export: future work with a privacy doc.

## Verify

- `pnpm test:integration` — `tests/integration/auth-adapter.test.ts`, on
  PGlite with every migration applied: creates a nameless user with an
  account and a session, checks that each adapter key rejects a duplicate,
  and checks that deleting the user removes its accounts and sessions and
  nobody else's.

- `pnpm test:integration` — `tests/integration/auth-gate.test.ts`: protected
  API routes, including itinerary deletion/generation and live venue discovery,
  return 401 without a session and do not reach domain or OpenStreetMap services;
  signed-in requests reach their expected service/domain operation.

- The [GitHub session runbook](../runbooks/auth-session-verification.md)
  checks live sign-in: a session survives a reload, sign-out ends it, and a
  forged session cookie gets 401. Its two-account isolation steps (4–6) are
  still to be run.

## Key decisions

- [ADR-0003](../adr/0003-dev-identity-stub.md) — why the stub exists and how it's guarded.
