# @project/auth — identity / auth

Who the current request is for. Auth.js v5, GitHub OAuth, database sessions.
The browser holds a random session token. `currentUserId()` looks that token
up and returns the user id, or `null`.

## Public API

All exports come from `src/index.ts`:

| Export | What it does |
|---|---|
| `currentUserId()` | The session user's id, or `null`. |
| `handlers` | `GET` and `POST` for `/api/auth/[...nextauth]`. |
| `auth` | Reads the current session. |
| `signIn` / `signOut` | Server Actions for the login form and the header. |

## Dependencies

- `next-auth` — Auth.js v5
- `@auth/prisma-adapter` — writes `Account` and `Session` through Prisma
- `@project/db` — the Prisma client
- `next` — the App Router route handlers

GitHub credentials and `AUTH_SECRET` live in `apps/web/.env.local`.

## Consumers

- `apps/web` — via `@project/auth`
