# Itinerary requests are slow or failing

**Use when:** `/api/itineraries` is slow or returns errors, or the failed-requests alert fires.
**Last drilled:** 2026-12-07

## Before you start

- Your own Application Insights resource and its connection string. Do not
  point a drill at a shared resource. Azure for Students allows only some
  regions; North Central US works.
- A GitHub OAuth app for local sign-in, with redirect URI
  `http://localhost:3000/api/auth/callback/github`.
- Blast radius: your local instance and your own Application Insights resource.

## Steps

1. In terminal 1, run `pnpm db:dev`.
2. In terminal 2, set the private settings, then run `pnpm dev:web`. Run the
   web app directly: Turbo passes only the telemetry variables through to
   `pnpm dev`, so `DATABASE_URL` and the auth settings would be dropped.
   ```powershell
   $env:APPLICATIONINSIGHTS_CONNECTION_STRING = "<connection string>".Trim()
   $env:OTEL_SERVICE_NAME = "studyorbit-web"
   $env:AUTH_SECRET = "$([guid]::NewGuid())$([guid]::NewGuid())"
   $env:AUTH_GITHUB_ID = "<client ID>"
   $env:AUTH_GITHUB_SECRET = "<client secret>"
   pnpm dev:web
   ```
   Expect `Ready` with no instrumentation error. A leading space in the
   connection string fails with "No instrumentation key"; `.Trim()` removes it.
3. Sign in at `http://localhost:3000`, then open
   `http://localhost:3000/api/itineraries` in the same browser a few times.
   Expect HTTP 200 and one `Itinerary request completed` log line per request.
   Its `trace_id` is the Application Insights operation ID.
4. After 3–5 minutes, open **Search** in Application Insights, paste a
   `trace_id`, and open `GET /api/itineraries/route`. Expect the request,
   `prisma:engine:db_query` dependencies with the SQL under **Command**, and
   the `Itinerary request completed` trace in one transaction.
5. In the Application Insights resource's linked Log Analytics workspace, open
   **Logs** in KQL mode and run each section of
   [itinerary-performance.kql](../queries/itinerary-performance.kql)
   separately. Record request count, p95, queries and database time per
   request, and the slowest statements.
6. Create an alert rule on the Application Insights resource: signal
   **Failed requests**, aggregation **Count**, **Greater than** `0`, check every
   1 minute over 5 minutes, with an action group that emails an inbox you read.
   This is a drill on your own resource, not a team alert. The shared alert is
   proposed in [ADR-0012](https://github.com/JasonH-1/StudyOrbit/blob/84f6120f409fb5178f3621fb4c968b4226aca567/docs/adr/0012-failed-requests-alert.md).
7. ⚠ Stop `pnpm dev:web`, then break the database password in terminal 2:
   ```powershell
   $env:DATABASE_URL = "postgresql://postgres:wrong-password@127.0.0.1:5433/postgres"
   pnpm dev:web
   ```
   Every database read on this instance fails until step 9.
8. Refresh `/api/itineraries` and `/api/health` a few times. Expect 401 from
   `/api/itineraries` (the session lookup fails first and Auth.js treats it as
   signed out) and 503 from `/api/health`.
9. Stop `pnpm dev:web`, run `Remove-Item Env:DATABASE_URL`, and start it again.
   Expect HTTP 200 from `/api/health`.

## Verify it worked

- The alert shows **Fired** under the resource's **Alerts** within about
  10 minutes of step 8, and the email arrives.
- After step 9, `/api/health` returns 200 and the alert resolves.

## If this didn't work

- No telemetry: check that the connection string is set in the terminal that
  runs `pnpm dev:web` and that `TELEMETRY_TO_CONSOLE` is not `1`. Use
  [telemetry-local.md](telemetry-local.md) to confirm spans locally.
- Database spans missing from the request: confirm `@prisma/instrumentation`
  starts in `apps/web/instrumentation.node.ts`. Bare `pg.query` spans run in
  a separate operation and do not attach to the request.
- No alert email: check the action group's address under
  **Monitor → Alerts → Action groups**.

## Related

- Spec: [`docs/specs/observability.md`](../specs/observability.md)
