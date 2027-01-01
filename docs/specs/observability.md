---
type: infrastructure
---
# Observability — production behavior is answerable

"It's slow" gets answered — what, for whom, since when — from dashboards, not
console.logs and redeploys.

## Behavior

- Logs are structured JSON (request id, user id, route, duration) via
  `packages/log` (pino). Local dev prints readable console output; production
  ships to App Insights. Same call sites — the transport is the seam.
- Auth.js route handlers log the route pattern, method, HTTP status, and duration.
  The shared logger supplies the active trace ID.
- The `/api/itineraries` collection route (`GET` and `POST`) logs the route,
  method, HTTP status, and duration as `Itinerary request completed`, at error
  for 5xx and warn for 4xx. The `/api/itineraries/[id]` routes do not.
- The `/api/preferences` GET and PUT handlers emit one structured success log
  with route, method, user ID, and duration; they do not log request bodies.
- DB dependency timings are visible per request in App Insights.
- Saved KQL lives in `docs/queries/`; `preferences-api-performance.kql`
  covers `/api/preferences` volume, latency, DB time, and failures. It targets
  the classic Application Insights resource Logs tables (`requests`,
  `dependencies`, `traces`), not the linked Log Analytics workspace tables.
- One slow request is traceable URL → handler → the exact query, dashboards only.
- A heavy seed (500+ records) + a load script in `/load` produce a repeatable
  performance report.

## Constraints & decisions

- Logs never contain secrets, tokens, or full request bodies.
- No alerting/SLOs at class scale (recorded, not forgotten).

## Verify

- The trace walkthrough reproduces on demand. Use the [auth telemetry
  runbook](../runbooks/authentication-monitoring.md) for auth latency, HTTP
  failures, and matching logs, and the [itinerary
  runbook](../runbooks/itinerary-monitoring.md) for itinerary latency and
  database time.
- Heavy seed + load script emit the report; numbers ride the PR that changes
  performance-relevant code.

The web server starts Node telemetry when a destination is configured.
Console mode takes precedence over Application Insights. The shared logger
adds the active trace ID and the web SDK forwards log records to the selected
destination. See the [local telemetry drill](../runbooks/telemetry-local.md).
