# Production smoke test

> **Drill status: NOT YET RUN.** Run every check against the live deployment after each production deploy. Do not mark a check passed from a local run, a code review, or a green CI build. The first completed run must replace every pending result below with observed evidence and the runner's name.

## Run

1. Set the live app URL and Azure Container Apps identifiers. Use the production host only; do not include a trailing slash.
   ```bash
   export APP_URL="https://<your-production-host>"
   export APP_NAME="<container-app-name>"
   export RESOURCE_GROUP="<resource-group>"
   ```

2. Check health. Require HTTP 200 and `"db":"ok"`.
   ```bash
   curl -i "$APP_URL/api/health"
   ```

3. Check HTTPS enforcement. Open the HTTP URL and confirm it redirects to HTTPS or refuses the connection. A page served over plain HTTP is a failure.
   ```bash
   curl --max-time 15 -sS -o /dev/null -w 'HTTP %{http_code}; final URL %{url_effective}\n' "http://${APP_URL#https://}"
   ```
   If the request is refused, record the refusal as a pass. If it returns a page over HTTP without redirecting to HTTPS, record a failure.

4. Sign in with GitHub on the production URL using the production OAuth application. In browser DevTools, open **Application → Cookies** for the production host. Confirm `__Secure-authjs.session-token` exists and that **HttpOnly** and **Secure** are enabled. Sign out after recording the result.

5. Verify user-data isolation with two separate accounts and browser sessions.
   - Sign in as Person A. Create a study request and create its draft itinerary.
   - Record the study-request ID and itinerary ID; do not share session cookies.
   - Sign in as Person B on a separate browser profile or phone. Create a different study request and itinerary.
   - Confirm Person A cannot see Person B's records in their lists.
   - While signed in as Person A, request Person B's item URL (for example, `/api/study-request/<B-request-id>` and `/api/itineraries/<B-itinerary-id>`). Require 404 for each foreign record.
   - Confirm each person can still access their own records. Record only non-sensitive IDs and HTTP outcomes.

6. Complete the core StudyOrbit flow on a real phone using cellular data with Wi-Fi disabled. Sign in, create a study request, find a suitable study venue, create a draft itinerary from the request, and open the itinerary. Record the device/browser, cellular connection, and any broken or unusable step. Do not use desktop emulation as a substitute.

7. Check cold start. Leave the app idle for at least ten minutes so the Container App can scale to zero. Then load the app and record the first response time.
   ```bash
   curl -sS -o /dev/null -w 'HTTP %{http_code}; first byte %{time_starttransfer}s; total %{time_total}s\n' "$APP_URL/"
   ```
   Record the measured value; do not substitute a local or warm-request timing.

8. Check that secrets are not exposed. In the browser, view page source and search the loaded JavaScript in DevTools → Sources for the production `AUTH_GITHUB_SECRET` value. Confirm there are no matches. Never paste the secret into this runbook, an issue, a terminal transcript, or a PR. From the repository root, list tracked environment files:
   ```bash
   git ls-files | grep -i env
   ```
   Require `.env.example` and no other tracked environment files. Record the exact filenames returned.

9. Check production logs. Start the log stream, then load a page or call the health endpoint and confirm the request appears.
   ```bash
   az containerapp logs show -n "$APP_NAME" -g "$RESOURCE_GROUP" --follow
   ```
   Stop the stream with Ctrl+C after observing the request. Do not copy secrets, tokens, or personal data into the results.

10. Record the currently serving revision for rollback reference.
    ```bash
    az containerapp revision list -n "$APP_NAME" -g "$RESOURCE_GROUP" -o table
    ```
    Identify and record the active revision serving traffic. Do not deactivate or change traffic during this smoke test.

## Results

Complete this table during the live run. Use the date and names of the people who actually performed each check. For a failed check, record the observed behavior and link the GitHub issue. Do not leave a failed check marked as passed after creating an issue.

| # | Check | Result (PASS/FAIL) | Runner | Evidence / notes / issue |
|---|---|---|---|---|
| 1 | Health | NOT RUN | — | Live URL required |
| 2 | HTTPS | NOT RUN | — | Live URL required |
| 3 | Production GitHub sign-in and secure session cookie | NOT RUN | — | Requires production OAuth sign-in |
| 4 | Two-user data isolation | NOT RUN | — | Requires two separate accounts |
| 5 | Core flow on phone over cellular | NOT RUN | — | Requires a real phone and cellular connection |
| 6 | Cold start after at least 10 minutes idle | NOT RUN | — | Record first-response time: pending |
| 7 | No secrets in page/source or tracked env files | NOT RUN | — | Requires browser inspection and repository checkout |
| 8 | Container App logs | NOT RUN | — | Requires Azure CLI access |
| 9 | Active revision recorded for rollback | NOT RUN | — | Requires Azure CLI access |

**Run date:** Pending live execution  
**Run by:** Pending live execution  
**Cold-start first-response time:** Pending live execution  
**Active revision (last known good):** Pending live execution

## If a check fails

1. Record the observed result and timestamp in the table.
2. Open a GitHub issue with the failing check, expected behavior, actual behavior, safe evidence, and reproduction steps.
3. Link the issue in the corresponding results row.
4. Notify the team; do not hide or overwrite a failure.
5. Follow the deployment procedure in [Deploy spec](../specs/deploy.md) with the team before changing production traffic or revisions.

## Verify

1. Have a teammate who did not write this runbook execute all nine checks against the live URL.
2. Confirm the teammate can follow each step without undocumented knowledge.
3. Confirm all result rows contain an outcome, runner, and evidence.
4. Re-run this procedure after the next production deploy and update the dated results.

## References

- [Web app and health contract](../specs/web.md)
- [Authentication contract](../specs/auth.md)
- [Study request contract](../specs/planning/study-requests.md)
- [Itinerary contract](../specs/planning/itineraries.md)
- [Deployment contract](../specs/deploy.md)
