# Place search timed out for any radius past 1 km

**Filed:** reported in the team channel on 2026-12-08 (no issue) · **Fixed:** the PR that adds this file · **Spec:** `docs/specs/venues/catalog.md`

## Report

On the live site, "Find study spots" in the planner failed with "The free
place search took too long. Try a smaller radius or a specific place type."
Two people saw it on 2026-12-08. The browser showed
`GET /api/venues/discover?...&radius=5000...` returning 504. Searches at
1 km worked; anything larger failed.

Smallest reproduction: an Overpass query for named libraries within 5 km of a
point in Manhattan (40.7687, -73.9647), sent to `ovp.dresel.systems`.

## Expected vs actual

The spec says Overpass searches "use a 10-second server-side query timeout
and 8-second client timeout per endpoint", with a regional fallback when the
primary is overloaded. The planner searches 5 km and expects study spots back.

What the system did on each 5 km search:

1. `overpass.private.coffee` answered 200 with an HTML error page (its
   database was down: `runtime error: open64 ... osm3s_osm_base`). The JSON
   parse failed and the code moved on, as designed.
2. `ovp.dresel.systems` needed 6–12 s for the query (0.8 s at 1 km), so the
   client aborted it at 4 s, not the 8 s the spec states.
3. Photon's nearby search, the last fallback, also had 4 s and timed out on
   the live server. The route turns that timeout into the 504.

## Root cause

The query asked Overpass for `node(around:5000,…)` and `way(around:5000,…)`
as the only spatial filter. In a dense city that is slow: 6–9 s for
libraries and 6–12 s for cafés at 5 km on dresel. Once, the café query hit
the server's own 10 s limit and came back empty. Filtering by tag inside a
bounding box first, then applying `around:` to that smaller set, returns
the same kind of result in 0.7–1.3 s at 5 km and 1.3–2.1 s at 10 km.

That slowness had been hidden by a longer client timeout. Commit `2ff620a`
(2026-11-26, the Photon nearby-places fallback) lowered the Overpass timeout
from 8 s to 4 s, so Photon could be tried within a reasonable wait. The spec
was not updated. From then on, every search past about 1 km depended on
Photon. When private.coffee went down as well, the planner depended on
Photon alone. On the live server Photon did not answer within 4 s. We did
not measure it from Azure; from a developer machine it answered in 0.5–1 s.

## The fix

Overpass is now asked for the tagged places inside a `[bbox:…]` around the
point first, and `around:` is applied only to that set. The client timeout
is back to the 8 s the spec states.

A box alone (no `around:`) was tried first and was just as fast, but it is
the wrong shape. Overpass returns its capped candidates in map-tile order,
not by distance, so most of them landed in the box's corners outside the
radius. At 5 km in Midtown it found only 3 cafés.

## Why our defenses missed it

- The search tests mock `fetch`, so they never see real latency. They
  asserted the shape of the query string (`around:`), which locked in the
  slow form rather than its speed.
- The timeout change landed without a spec change, and review did not
  compare the code to the spec. This is the "a PR that changes behavior
  updates the spec" rule, broken in a constant.
- Nothing watched the discover route's latency or error rate on the live
  site. Venue API performance monitoring was still in review at the time.
- Local testing goes through the same public servers, but at 1 km or with a
  healthy private.coffee the slow path is never hit.

## What changed beyond the fix

- Spec amended (`docs/specs/venues/catalog.md`, "Public service etiquette
  and attribution"): it now describes the box-then-radius search and
  Photon's nearby search as the last fallback. The 8 s timeout it states is
  true again.
- Test (`tests/openstreetmap.test.ts`): the query test now requires a box of
  the right size, and `around:` applied only to the box's candidates. It
  fails on the old query.
- Not changed: private.coffee is still tried first. It fails fast while it
  is down, so it costs little. The planner still runs its three study-spot
  searches with `Promise.all`, so one failed type still fails the whole step.
