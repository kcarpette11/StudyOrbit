---
type: feature
---

# Users can manage their own study requests

## Why

Users need to describe when and how long they want to study so the app can
eventually prepare a study itinerary.

## Where it lives

- `packages/domain/src/schemas/study-request.ts`
- `packages/domain/src/queries/study-requests.ts`
- `apps/web/app/api/study-request/route.ts`
- `apps/web/app/api/study-request/[requestId]/route.ts`
- `packages/domain/tests/study-request-schema.test.ts`
- `tests/integration/study-requests.test.ts`

## Behavior

- `GET /api/study-request` lists only the signed-in user's requests, ordered
  by plan date and then start time.
- `POST /api/study-request` creates a request owned by the signed-in user and
  returns 201.
- `GET /api/study-request/{requestId}` returns one of the signed-in user's
  requests. Missing and foreign requests both return 404.
- `PATCH /api/study-request/{requestId}` partially updates one of the signed-in
  user's requests and returns the updated request. Missing and foreign
  requests both return 404.
- The client never supplies the owner `userId`; the server derives it from the
  identity helper and scopes every query by that value.
- `planDate` is today or a future UTC calendar date. `windowStart` and
  `windowEnd` are valid local times, with the end after the start.
- `desiredStudyMin` is a positive integer no greater than the window length.
- `originLat` and `originLng` are optional, must be supplied together, and
  must be within latitude/longitude bounds.
- `wantsMeal` defaults to false. When true, `mealType` is required and is one
  of `coffee`, `lunch`, or `dinner`; when false, `mealType` is omitted.
- PATCH validates the effective request after combining stored values with
  supplied fields, so partial updates cannot leave related fields invalid.
- PATCH accepts `null` to clear optional origin coordinates and `mealType`.
  Both coordinates must be cleared together; setting `wantsMeal` to false
  requires clearing any stored `mealType` in the same PATCH request.
- Invalid JSON or input returns 400; absent identity returns 401; Prisma
  missing-record errors map to 404; unexpected failures return 500. Responses
  use `{ error: { code, message } }`; raw errors never reach the client.
- No delete operation is exposed. Itineraries are out of scope for this spec.

| Path | Method | Input | Success | Errors | Scoped by |
| --- | --- | --- | --- | --- | --- |
| `/api/study-request` | GET | none | 200, `{ requests }` | 401, 500 | `userId` |
| `/api/study-request` | POST | create schema | 201, `{ request }` | 400, 401, 500 | `userId` |
| `/api/study-request/{requestId}` | GET | none | 200, `{ request }` | 401, 404, 500 | `userId` |
| `/api/study-request/{requestId}` | PATCH | partial schema | 200, `{ request }` | 400, 401, 404, 500 | `userId` |

## Examples

| State / input | Behavior |
| --- | --- |
| Valid future request | 201, request created for current user |
| End time equal to start time | 400 VALIDATION |
| Meal requested without a meal type | 400 VALIDATION |
| PATCH sets `wantsMeal` to true without `mealType` on a request that has none | 400 VALIDATION |
| PATCH clears only one origin coordinate | 400 VALIDATION |
| Another user's request ID | 404 NOT_FOUND |
| Database unavailable | 500 SERVER_ERROR with no raw database details |

## Verify

Run `pnpm test`, `pnpm typecheck`, and `pnpm build`. With `pnpm dev` running,
create a request with `POST /api/study-request`, fetch it from the collection
and detail routes, patch one field, then repeat the detail request using a
different signed-in user and verify it returns 404. Also send invalid JSON and
invalid field combinations and verify they return 400 with the standard error
shape.

## Constraints & decisions

- The route uses singular `/api/study-request` as requested; one resource's
  identifier is a path segment under the same route.
- Queries and validation stay in `packages/domain`, per ADR-0009.
- Writes trust only server-derived identity, never a client-provided owner ID.
- UTC supplies a deterministic date boundary because study requests store no timezone.
- Deletion and itinerary creation or updates are deliberately not included.

## Out of scope

- Generating, reading, updating, or deleting itineraries; no itinerary
  endpoint is added by this feature.
- Authentication replacement; the existing identity helper remains the
  source of the current user.
- Pagination and filtering; the initial collection response returns all of
  the current user's study requests.