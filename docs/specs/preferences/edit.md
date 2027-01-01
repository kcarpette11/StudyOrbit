---
type: feature
---
# A student reads and saves their study preferences

## Why
StudyOrbit picks study spots and food for a student. To pick well it has to
know how far they will travel, what a study spot must have, and what they
eat. Preferences are set once and reused by every plan.

## Where it lives
- `packages/domain/src/preferences.ts` — `SavePreferences` (Zod),
  `getPreferences`, `savePreferences`, per ADR-0009.
- `apps/web/app/api/preferences/route.ts` — `GET` and `PUT`.
- `apps/web/components/PreferencesForm.tsx` — the Client Component.
- `apps/web/components/PreferencesForm.test.tsx` — finds the form the way
  assistive tech does (role + name) and checks where focus goes.
- `apps/web/app/preferences/page.tsx` — the Server Component that loads the
  saved values and renders the form.
- `tests/integration/preferences-venues.test.ts`.

## Behavior

| Route | Method | Success | Failure |
|---|---|---|---|
| `/api/preferences` | GET | `200 { preferences }` | `401 { error: { code: "UNAUTHENTICATED", message } }` (no session), `500` |
| `/api/preferences` | PUT | `200 { preferences }` | `400 { error: { code: "VALIDATION", message } }`, `401 { error: { code: "UNAUTHENTICATED", message } }` (no session), `404 { error: { code: "NOT_FOUND", message } }` (no profile yet), `500` |

`preferences`, in both directions:

| Field | Type | Rule |
|---|---|---|
| `maxCommuteMin` | number or null | whole minutes, 5–180; null means no limit |
| `maxFoodWalkMin` | number | whole minutes, 1–60 |
| `transitMode` | string | `walk`, `transit`, `bike`, `drive` |
| `needsWifi` | boolean | |
| `needsOutlets` | boolean | |
| `maxNoiseLevel` | string or null | `silent`, `quiet`, `moderate`, `loud`; null means any |
| `dietaryTags` | string[] | any of `vegetarian`, `vegan`, `halal`, `kosher`, `gluten_free` |
| `bufferMin` | number | whole minutes, 0–60 |

- Both routes act on the current user's preferences. The user comes from the
  identity layer; there is no id in the URL or the body, and one sent anyway
  (`userId` or `id` in the body, `?userId=` in the URL) is ignored.
- `GET` for a user who has never saved returns the defaults (no commute
  limit, 10-minute food walk, walk, no requirements, no tags, no buffer). It
  writes nothing.
- `PUT` replaces the whole set, so every field is required. It creates the
  preference row on the first save and overwrites it after.
- `PUT` never creates the user. A user with no profile yet (no `User` row;
  see [users/me](../users/me.md), `POST /api/me`) gets a 404 and nothing is
  written.
- `dietaryTags` come back de-duplicated and sorted.
- A body that is not JSON, or that fails a rule, gets a 400 whose `message`
  is the first failed rule in plain English. Nothing is written.

## UI states

`PreferencesForm` holds three pieces of state: the field values, the values
the server last confirmed, and one `status` (`idle | saving | error | saved`).
Whether the form is dirty is computed by comparing the first two.

```mermaid
stateDiagram-v2
  [*] --> clean
  clean --> dirty: edit
  dirty --> clean: edit back to saved values
  dirty --> saving: submit
  saving --> saved: 200 · server values become the baseline
  saving --> error: 400 / 404 · API message
  saving --> error: fetch throws / non-JSON reply
  error --> saving: submit (retry)
  error --> dirty: edit · message clears
  error --> clean: edit back to saved values
  saved --> dirty: edit · confirmation clears
```

| Stop | What the user sees |
|---|---|
| clean | Fields show the saved values. Save is dimmed. |
| dirty | At least one field differs from the saved values. Save is active and reads "Save preferences". |
| saving | Fields locked; Save is dimmed, reads "Saving…", and holds focus. |
| error | Red message under Save, announced at once; fields keep what was typed; Save is active. |
| saved | Green "Preferences saved.", announced politely; fields show the saved values; Save is dimmed. |

"Dimmed" means `aria-disabled="true"`: Save stays a Tab stop and screen
readers call it dimmed or unavailable, but pressing it does nothing.

- The error message is the API's `error.message` when there is one. When
  `fetch` itself throws it is "Couldn't reach the server. Check your
  connection and try again." When the reply is not JSON it names the status
  code.
- There is no arrow out of `saving` for a click or a keystroke: the fields
  are locked and `submit()` returns early, so a double-click sends one
  request.

### Keyboard and screen readers

The form follows WebAIM's form guidance and the APG Alert pattern, built
from native elements. This table is the contract; every row works with the
mouse put away.

| Key | Where | What happens | Focus after |
|---|---|---|---|
| Tab / Shift+Tab | anywhere | Visits every control in the order it appears: Getting around, Max commute, Max walk to food, Transit buffer, Wi-Fi, Outlets, Loudest I can work in, the five food boxes, Save. Save is a stop even when there is nothing to save. | next / previous control |
| Space | a checkbox | Ticks or unticks it. Save turns active, or dims again if the form is back to its saved values. | stays |
| Up / Down, or digits | a number box | Changes the number. | stays |
| Space, arrows, Enter, Escape | a dropdown | Native select: Space opens it, arrows move, Enter picks, Escape closes without a change. | stays on the dropdown |
| Enter | a number box (or a checkbox, in browsers that submit from one — Chrome does), form dirty | Submits. Fields lock; Save reads "Saving…". | moves to Save |
| Enter or Space | Save, form dirty | Submits. Fields lock; Save reads "Saving…". | stays on Save |
| Enter or Space | Save while dimmed, or Enter in a field with nothing to save | Nothing. | stays |
| (reply) | the save succeeded | "Preferences saved." is announced politely; Save dims. | stays on Save |
| (reply) | the save failed | The error is announced at once; fields keep what was typed; Save stays active, so a retry is one keypress. | stays on Save; Shift+Tab goes back to the fields |

- Every control is a native `<input>`, `<select>` or `<button>`, and its
  accessible name is its visible label.
- The checkboxes sit in two `<fieldset>`s whose `<legend>` names the group:
  "A study spot needs" (Wi-Fi, Outlets, Loudest I can work in) and "Food"
  (the five dietary boxes). Screen readers say the group name on the way in.
- Max commute's hint, "Leave blank for no limit.", is visible under the box
  and is its description, so it is read after the name.
- Two live regions are on the page from the first paint, empty:
  `role="alert"` for the error and `role="status"` for "Preferences saved.".
  Each message is written into a region that already exists.
- Text has at least 4.5:1 contrast and input borders at least 3:1 against
  white. Every control draws a 2px focus ring offset from its edge. Sizes are
  in rem.

## Examples

| State / input | Behavior |
|---|---|
| never saved, `GET` | 200 with the defaults; no row written |
| valid `PUT` | 200; a later `GET` returns the same values |
| `dietaryTags: ["vegetarian","halal","halal"]` | saved as `["halal","vegetarian"]` |
| `maxCommuteMin: 180` | 200 — the limit is inclusive |
| `maxCommuteMin: 500` | 400 "Max commute can't be more than 180 minutes." |
| `bufferMin: null` (field left blank) | 400 "Transit buffer must be a number of minutes." |
| `transitMode: "teleport"` | 400 "Transit mode must be walk, transit, bike, or drive." |
| `needsWifi` missing | 400 "needsWifi is required." |
| `PUT` before `POST /api/me` | 404 "Create your profile first, then save preferences."; no rows written |
| two users save | each `GET` returns only that user's values |
| A's `PUT` carries B's `userId` or row `id` in the body, or `?userId=B` | 200; only A's row changes; B's row is unchanged |
| signed in with no profile, `PUT` naming B | 404; nothing written; B's row is unchanged |
| no session, `GET` or `PUT` | 401 |
| change commute 30 → 45 → 30 in the form | Save active, then dimmed again |
| Enter in Max walk to food after changing it | focus moves to Save; "Preferences saved." is announced; focus is still on Save |
| Max commute 500, then Save | "Max commute can't be more than 180 minutes." is announced; focus is still on Save |

## Verify
- `pnpm test:integration` — the `preferences` blocks in
  `tests/integration/preferences-venues.test.ts`. The two-user block goes
  through the route and compares B's whole row after every attempt by A.
- With `pnpm dev` running, ride every arrow in the diagram at
  `http://localhost:3000/preferences`. For the 400, type 500 in Max commute.
  For the network arrow, change a field, stop the dev server and click Save:
  the form must land on `error`, not stay on "Saving…".
- `curl localhost:3000/api/preferences` with no session cookie returns 401.
- `pnpm test` — `apps/web/components/PreferencesForm.test.tsx` finds every
  control by role and name and checks that focus stays on Save after a save
  and after an error.
- Keyboard-only pass: with the mouse put away, walk every row of the
  keyboard table at `http://localhost:3000/preferences`.
- Screen-reader pass (VoiceOver ⌘F5 or NVDA): hear both group names, Save
  called dimmed when clean, "Preferences saved." after a save, and the 400
  message after typing 500 in Max commute.

## Constraints & decisions
- **One status, not several booleans.** `busy`, `error` and `saved` as three
  booleans allow eight combinations; most are meaningless. A single union
  makes them unwritable.
- **Dirty is computed, not stored.** A stored flag would stay set after the
  user types a value back to what it was.
- **Any edit leaves `error` and `saved`.** The message describes the previous
  attempt.
- **PUT, not PATCH.** The form always sends every field, so replacing the set
  is simpler than merging and has one validation path.
- **Reading never writes.** Defaults are computed, so a visit to the page
  does not create rows.
- **Preferences never create the user.** `POST /api/me` owns that, so it can
  still succeed after a student has visited this page.
- **The form does not import the Zod schema.** The `packages/domain` barrel
  pulls in the Prisma client, which must not reach a browser bundle. Every
  rule is enforced once, on the server, and shown through `error.message`.
- **First failed rule only.** The 400 carries one message, not a per-field
  list; the form has one place to show it.
- **Save is `aria-disabled`, not `disabled`.** A natively disabled button
  leaves the Tab order, and one that disables while it has focus drops focus
  to the top of the page. `submit()` already refuses a save with nothing to
  send, so the attribute only has to say so.
- **Focus moves to Save when a save starts.** Locking the fieldset disables
  whichever field had focus (Enter in a number box submits), so focus goes to
  the one control that stays focusable. It does not move when the reply
  arrives: the live regions announce the result, and an alert does not move
  focus (APG Alert).
- **Live regions exist before their message.** A `role="status"` element
  that arrives already holding its text is often not announced, so both
  regions are rendered empty and only their contents change.
- **The error is not attached to a field.** The API names no field, so the
  message is announced rather than linked to an input with
  `aria-describedby`.
- `dietaryTags` is a fixed list, stored comma-separated in one column.

## Out of scope
- Using preferences to rank venues or build an itinerary — not built yet.
- Creating and reading the user — see [users/me](../users/me.md).
- Per-field error messages — needs the API to name the failing field.
- Reduced motion and forced-colors mode — the form has no animation and uses
  native controls; neither is checked yet.