---
type: feature
---

# Users can create and view only their own profile

## Why

Each user needs a profile (name, email, and optionally where they live)
so the app can plan study trips from their home.

## Where it lives

- `packages/domain/src/schemas/user.ts`
- `packages/domain/src/queries/users.ts`
- `apps/web/app/api/me/route.ts`
- `packages/domain/tests/userschema.test.ts`
- `apps/web/components/ProfileForm.tsx`

## Behavior

- `GET /api/me` returns your profile, or 404 if you don't have one.
- `POST /api/me` creates your profile and returns 201.
- You can only see your own profile. Anyone else gets 404.
- Bad input gets a 400 error. No user signed in gets a 401.
- A duplicate email or a second profile gets a 409. and
- Database errors get a 500.

| Path    | Method | Input      | Errors           | Scoped by |
| ------- | ------ | ---------- | ---------------- | --------- |
| /api/me | GET    | none       | 401, 404,500     | userId    |
| /api/me | POST   | CreateUser | 400, 401,409,500 | userId    |

## UI states

The create-profile form (`apps/web/components/ProfileForm.tsx`) calls `POST /api/me`.

```mermaid
stateDiagram-v2
  [*] --> empty
  empty --> ready: type name + email
  ready --> empty: clear a field
  ready --> submitting: submit
  submitting --> empty: 201 · clear + refresh
  submitting --> error: 400 / 401 / 409 / 500 · show API message
  submitting --> error: network failure · catch
  error --> submitting: submit
  error --> error: type (message stays)
```

Arrows ridden in the browser:

- 201: typed a valid name and email, clicked Create profile; form cleared.
- 409: submitted a different name and email; saw "Profile or Email already exists" (the dev user already has a profile).
- 400: email `abc`; saw "Enter a valid email".
- network failure: stopped `pnpm dev`, submitted; button recovered and showed "Network problem. Check your connection and try again."
- 401: not reachable from the browser form; the dev stub always signs in as `demo-user`.

## Examples

| State / input            | Behavior             |
| ------------------------ | -------------------- |
| POST with email and name | 201, profile created |
| POST with `{}`           | 400 VALIDATION       |
| POST with `homeLat: 200` | 400 VALIDATION       |
| GET with no session      | 401 UNAUTHENTICATED  |

## Verify

run `pnpm test`. Then, with `pnpm dev` running:

```bash
curl -s localhost:3000/api/me
curl -s -X POST localhost:3000/api/me -H 'content-type: application/json' \
  -d '{"email":"test@example.com","name":"Zahin"}'
curl -s -X POST localhost:3000/api/me -H 'content-type: application/json' -d '{}'
curl -s -X POST localhost:3000/api/me -d 'not json'
```

A request with no session cookie returns 401.

## Constraints & decisions

- It's `/api/me` instead of `/api/users` so no one can list other users.
- `name` is required here even though the `User.name` column is nullable.
  The column allows null for users created by OAuth sign-in (see
  [auth](../auth.md)); a profile created through this endpoint always has a name.

## Out of scope

- Updating a profile: not built yet.
- User preferences: no spec yet.
