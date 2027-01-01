
---
type: feature
---

# Users can create and view their itineraries

## Why

Users need to turn an existing study request into a draft itinerary that
can eventually hold an ordered study plan with study sessions, meals,
transit, and buffer time.

This feature creates and retrieves itineraries and generates a persisted study-day schedule from selected OpenStreetMap venues and the user's saved preferences.

## Where it lives

- `packages/domain/src/schemas/itinerary.ts`
- `packages/domain/src/queries/itineraries.ts`
- `packages/domain/src/index.ts`
- `apps/web/app/api/itineraries/route.ts`
- `apps/web/app/api/itineraries/[id]/route.ts`
- `apps/web/app/itineraries/page.tsx`
- `apps/web/components/ItinerariesWorkspace.tsx`
- `apps/web/components/ItinerariesWorkspace.test.tsx`
- `packages/domain/tests/itinerary-schema.test.ts`

## Behavior

- `POST /api/itineraries` creates a draft itinerary from an existing
  study request owned by the signed-in user.
- The client supplies only `requestId`. The server derives `userId`
  and `planDate` from the authenticated identity and study request.
- A study request that does not exist or belongs to another user returns
  404. An existing itinerary for that request returns 409.
- Successful creation returns 201 with `{ itinerary }`.
- A new itinerary starts with status `draft`, zero study minutes,
  zero transit minutes, and no items.
- `GET /api/itineraries` lists only the signed-in user's itineraries,
  ordered by plan date and then creation time. Each itinerary includes
  its items ordered by sequence.
- `GET /api/itineraries/{id}` retrieves one itinerary, including its
  request time window, ordered items, and linked venues. Missing and foreign
  itineraries both return 404.
- `DELETE /api/itineraries/{id}` deletes only an itinerary owned by the
  signed-in user. Its scheduled items are removed through the existing
  relation cascade; missing and foreign itineraries both return 404.
- `POST /api/itineraries/{id}/generate` validates selected OpenStreetMap
  place identifiers, derives the schedule from the owned study request and
  saved preferences, then transactionally upserts venues, replaces the
  itinerary items, and sets the itinerary's status to `confirmed`. A draft is
  a day that has no schedule yet; generating one makes it the user's plan.
  Regenerating a confirmed itinerary keeps it `confirmed`.
- Generated items include study, meal, transit, and buffer blocks with
  timestamps, sequence, notes, and a study-spot ranking score.
- Commute and food-walk limits are checked before persistence. Travel
  durations use straight-line distance and average mode speeds; they are
  estimates, not live routes, traffic, or public transit schedules.
- Existing `Venue`, `Itinerary`, and `ItineraryItem` columns are sufficient;
  no database migration is required for this feature.
- All endpoints require an authenticated identity. Missing identity
  returns 401.
- Invalid JSON or invalid creation input returns 400.
- Unexpected failures return 500 using the standard error shape:
  `{ error: { code, message } }`. Raw database errors are not returned.
- The client cannot choose the itinerary owner or plan date.

| Path | Method | Input | Success | Errors | Scoped by |
| --- | --- | --- | --- | --- | --- |
| `/api/itineraries` | GET | None | 200, `{ itineraries }` | 401, 500 | `userId` |
| `/api/itineraries` | POST | `{ requestId }` | 201, `{ itinerary }` | 400, 401, 404, 409, 500 | `userId` |
| `/api/itineraries/{id}` | GET | None | 200, `{ itinerary }` | 401, 404, 500 | `userId` |
| `/api/itineraries/{id}` | DELETE | None | 200, `{ success: true }` | 401, 404, 500 | `userId` |
| `/api/itineraries/{id}/generate` | POST | `{ studySpot, mealSpot }` | 200, `{ itinerary, estimates }` | 400, 401, 404, 500 | `userId` |


## Itineraries workspace page

- The authenticated `/itineraries` page lists only the signed-in user's saved itineraries.
- The workspace shows summary counts for all itineraries, upcoming plans, and total planned study time.
- Users can search by date, itinerary status, activity type, venue name, venue address, or item notes.
- Users can filter by draft / confirmed / exported status and by upcoming / past date. A confirmed itinerary is shown as "Planned"; a draft is a day with no schedule yet.
- Users can sort by soonest date, latest date, or most planned study time.
- Selecting a card loads the itinerary detail endpoint and shows its request time window, status, study/travel totals, and ordered activity timeline.
- Timeline entries show the activity type, time range, linked venue and address when present, explanatory notes, and the study match score when available.
- Each venue links to Google Maps for external place context (by name and address, or its coordinates).
- Empty drafts link back to the planner at that day (`/planner?request=<requestId>`) so users can finish it. The page also links to the planner and venue discovery.
- Users can refresh the list, retry list/detail failures, and print the selected itinerary.
- Users can delete an itinerary after an explicit confirmation. The delete endpoint scopes the write to the authenticated user and does not expose another user's itinerary.
- The page is focused on reviewing and printing saved plans. Creating and regenerating schedules remains in the Study Day Planner; item-level editing and status transitions are not introduced by this page.

## Study Day Planner page

- The authenticated `/planner` page plans one study day as a sequence of steps drawn as planets on a line: When, How long, Where you'll start, Breaks, then Pick a study spot, Pick a place for the break (only when a break is wanted), and Save your day.
- Only the first step shows at first. Each step opens when the one before it passes its check; answered steps collapse to a summary with a Change action that keeps the later answers.
- A starting location is required before places can be found.
- "Find study spots" saves the study request and creates its draft itinerary in one action. Changing a detail afterwards updates that request (PATCH) and reuses its draft rather than creating new ones.
- Saving the day generates the schedule into the draft and links to `/itineraries`.
- Each study spot, break place and saved venue links to Google Maps (by name and address, or a pin at its coordinates when there is no address). Places stay credited to OpenStreetMap.
- Both pick steps draw the places as numbered orbs around the starting point (study spots) or the chosen study spot (break places), matching the list's numbers. The orbs drift gently, and stay still under reduced motion. Picking a place, on the orbit or in the list, opens its details with an embedded Google map from the same search, without an API key; the details always show the selected place, and the map appears only there.
- `/planner?request=<requestId>` reopens the signed-in user's saved request at the study-spot step, reusing its existing draft. An unknown or foreign request id shows a not-found message and a fresh planner.
- The page does not list saved requests; saved days are reviewed on `/itineraries`.

## Examples

| State / input | Behavior |
| --- | --- |
| Valid owned study request | 201, draft itinerary created |
| Missing `requestId` | 400 VALIDATION |
| Unknown field such as `userId` | 400 VALIDATION |
| Study request does not exist | 404 NOT_FOUND |
| Study request belongs to another user | 404 NOT_FOUND |
| Itinerary already exists for the request | 409 CONFLICT |
| Itinerary belongs to another user | 404 NOT_FOUND |
| Missing identity | 401 UNAUTHENTICATED |
| Database unavailable | 500 SERVER_ERROR |

## Verify

Run `pnpm test`, `pnpm typecheck`, and `pnpm build`.

Verify that a signed-in user can create an itinerary from their own
study request, list it, and retrieve it by ID.

Verify that duplicate creation returns 409 and that a different user
cannot create an itinerary from another user's request or retrieve
another user's itinerary.

Verify invalid input, unauthenticated requests, and database failures
produce the documented error responses.

## Constraints & decisions

- Domain validation and database queries live in `packages/domain`,
  following ADR-0009.
- Writes trust server-derived identity, never a client-provided owner ID.
- `requestId` is unique on `Itinerary`, so each study request can have
  at most one itinerary.
- Itinerary items are returned in sequence order.
- Place discovery is sourced from OpenStreetMap and requires its attribution.
- Wi-Fi, outlets, noise level, dietary compatibility, and opening hours are
  not reliably verified by the discovery provider and are never claimed as
  confirmed.
- Travel estimates use documented straight-line approximations and should
  not be presented as directions or guaranteed journey times.

## Out of scope

- Turn-by-turn route geometry, live traffic, and public transit timetables.
- Verified venue amenities, dietary certifications, and opening hours.
- Manually adding, editing, or deleting individual itinerary items.
- Changing an itinerary's status directly (only generating a schedule moves it from `draft` to `confirmed`).
- Pagination and filtering.
