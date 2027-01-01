---
type: feature
---
# Venues are a shared catalog plus free OpenStreetMap discovery

## Why
StudyOrbit needs real places for study plans and nearby meal pairing. The
existing database catalog remains a manually curated source; live discovery
lets signed-in students search OpenStreetMap data without a paid API key or
billing account.

## Where it lives
- `packages/domain/src/venues.ts` — catalog validation and Prisma queries.
- `packages/domain/src/schemas/venue-discovery.ts` — live discovery validation.
- `apps/web/app/api/venues/route.ts` — catalog GET and POST.
- `apps/web/app/api/venues/[id]/route.ts` — catalog detail GET.
- `apps/web/app/api/venues/discover/route.ts` — live OpenStreetMap discovery.
- `apps/web/lib/openstreetmap.ts` — Nominatim geocoding and Overpass search.
- `tests/openstreetmap.test.ts` — provider request/response tests.

## Existing catalog behavior
The existing catalog endpoints remain available:

| Route | Method | Success | Failure |
|---|---|---|---|
| `/api/venues` | GET | `200 { venues: [...] }` | `400` invalid filter |
| `/api/venues/:id` | GET | `200 { venue }` | `404` not found |
| `/api/venues` | POST | `201 { venue }` | `400` invalid body, `409` duplicate |

The existing catalog filters include type, study/food flags, Wi-Fi, outlets,
noise level, name, and result limit. Catalog venues are shared reference data;
they are not scoped to an individual user.

## Free OpenStreetMap discovery

`GET /api/venues/discover` requires an authenticated user and a location
anchor. The anchor is browser coordinates (`lat` and `lng` together) or
user-entered city/neighborhood text (`location`). The endpoint never guesses
a student's location from the server's IP address.

| Parameter | Values | Behavior |
|---|---|---|
| `lat`, `lng` | valid coordinate pair | search around the student-selected point |
| `location` | 2–120 characters | geocode a city or neighborhood with Nominatim |
| `radius` | 100–10,000 meters; default 5,000 | radius around the selected/geocoded point |
| `type` | library, cafe, restaurant, coffee_shop, study_room | filter by OpenStreetMap tags |
| `q` | 1–80 characters | match a venue's mapped name |
| `limit` | 1–20; default 20 | max results returned |

- Coordinates from browser geolocation go directly to Overpass.
- Typed city/neighborhood searches are geocoded with Nominatim, then queried
  against the Overpass API.
- Results are sorted by straight-line distance from the selected point.
- Place details are normalized into a response for the UI; they are not
  written to Prisma by this discovery route.
- No API key, Google Cloud project, or billing account is required.
- Unknown typed locations return 404; invalid query input returns 400.
- Public endpoint throttling/unavailability is reported clearly to the UI.

## Public service etiquette and attribution

This feature uses Nominatim for typed-location geocoding, Photon as a
secondary OpenStreetMap-based geocoder if Nominatim fails or returns no match,
and the public Overpass API for place searches. The implementation tries the
Private.coffee Overpass instance first and falls back to the North American
dresel.systems regional instance if the first is overloaded. Overpass searches
request only named nodes and ways, cap the candidate set, and use a 10-second
server-side query timeout and 8-second client timeout per endpoint. A search
filters by tag inside a bounding box around the point first, then keeps the
matches within `radius` (`around:`). A radius filter over the whole area is
several times slower on the public servers past 1 km. If both Overpass
servers fail or return nothing, Photon's nearby search is tried.
Nominatim requests are serialized and spaced by at least 1.1 seconds per
running server process; Photon is used only as a fallback. Exact location
queries are cached in memory for 24 hours. Public geocoders and Overpass
services have fair-use limits and no availability guarantee. The UI only submits a geocoding request after the user presses Search;
do not add autocomplete or bulk geocoding. The public services are community
infrastructure, not an unlimited production SLA. If StudyOrbit usage grows, deploy a self-hosted instance or
select a dedicated provider rather than increasing public endpoint traffic.

Show visible attribution, `© OpenStreetMap contributors`, linked to
`https://www.openstreetmap.org/copyright`. OpenStreetMap data is available
under the Open Database License (ODbL); review the attribution and share-alike
requirements before redistributing a derived database. The links on each card
open the place in Google Maps (by name and address, or its coordinates) and
Google Maps directions to it, matching the planner.

## Verify
- `pnpm test` includes `tests/openstreetmap.test.ts`.
- With an authenticated local session:
  `curl 'http://localhost:3000/api/venues/discover?lat=40.7&lng=-73.9&radius=5000'`.
- A typed location such as `location=Brooklyn%2C+NY` first geocodes with
  Nominatim and then searches Overpass.
- No provider key is required in `.env`.

## Known limitations / next steps
- OpenStreetMap coverage varies by city and depends on community mapping.
  Some venues may have incomplete names or address tags and will be omitted.
- Map tags do not reliably describe Wi-Fi, outlets, noise, seating, opening
  hours, or whether a place is suitable for studying. Those require curated
  metadata or student contributions.
- The public Overpass services can be slow or temporarily rate-limited; one North American regional fallback is tried when the primary endpoint is unavailable.
- Ratings, photos, route-based commute duration, preference scoring, and an
  embedded interactive map are not included in this discovery slice.
- Keep the original manually curated catalog available for trusted metadata.
