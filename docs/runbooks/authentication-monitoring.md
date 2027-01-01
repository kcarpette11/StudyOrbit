# Diagnose authentication in Application Insights

## Match a request to a log

1. Connect a local or disposable StudyOrbit instance to your own Application
   Insights resource. Set `APPLICATIONINSIGHTS_CONNECTION_STRING` in its private
   environment and leave console mode off.
2. Request `/api/auth/session` and record the approximate UTC time and HTTP
   status. Signed-out session lookups can return HTTP 200 with a null session.
3. In the linked Log Analytics workspace, run the sections of
   [authentication-monitoring.kql](../queries/authentication-monitoring.kql)
   separately. Find the request by timestamp and path. Use its `OperationId`
   to match the trace to the `Auth request completed` log. Capture the
   operation ID, status, duration, and log message as evidence.
4. Run the latency and error summaries. HTTP results measure request failures.
   A successful HTTP response alone says nothing about whether a user signed in.

## Shared failed-request alert

[ADR-0012](https://github.com/JasonH-1/StudyOrbit/blob/84f6120f409fb5178f3621fb4c968b4226aca567/docs/adr/0012-failed-requests-alert.md)
proposes one shared alert. Once the team accepts the decision, use the
[failed-requests alert runbook](https://github.com/JasonH-1/StudyOrbit/blob/84f6120f409fb5178f3621fb4c968b4226aca567/docs/runbooks/failed-requests-alert.md)
to verify delivery in the disposable environment.
