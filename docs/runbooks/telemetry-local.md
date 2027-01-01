# Follow one request through StudyOrbit

A **trace** follows one request. A **span** measures one operation inside it. A **log** records what happened. The trace ID lets you match the health-check log to the request that caused it.

## Try it

From the repo root, install and check the project:

```sh
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm typecheck
TELEMETRY_TO_CONSOLE=1 OTEL_SERVICE_NAME=studyorbit-web LOG_LEVEL=debug pnpm dev
```

In a second terminal, run:

```sh
curl -i http://localhost:3000/api/health
```

Expect HTTP 200 and `"db":"ok"`. In the first terminal, find **Database health check passed**. The Pino JSON line has a `trace_id`. Find the exported log record with that message and the exported request span with the same ID. Span export can take several seconds. A 503 means the database probe failed. Check the database startup output and retry. Stop the app with Ctrl+C.

## How the files fit together

| File | Change and syntax |
| --- | --- |
| `apps/web/instrumentation.ts` | Next calls `register()` at server startup. `export` makes the function available to Next. `return` exits early. `await import(...)` loads the Node-only code after the runtime and environment checks pass. |
| `apps/web/instrumentation.node.ts` | `if (...) { ... } else { ... }` chooses one destination. Console mode creates exporters that print spans and log records. Azure mode calls `useAzureMonitor(...)` to send telemetry to Application Insights. The selected SDK receives logs from the shared logger. |
| `packages/log/src/index.ts` | Pino calls `mixin()` for each log. `?.` reads the span context only when a span exists. `condition ? a : b` chooses which object to add. A valid span adds `{ trace_id: span.traceId }`. An ordinary log outside a trace gets an empty object. When telemetry is enabled, `pino.multistream(...)` writes each record to the terminal and to a second stream. That stream uses `...fields` to collect the structured fields and `emit(...)` to forward one OpenTelemetry log with the same message and severity. |
| `apps/web/app/api/health/route.ts` | `log.debug({ route: "/api/health" }, "...")` attaches a searchable route field and a readable message to the successful database probe. Debug level keeps routine successes quiet at the normal production log level. |
| `apps/web/next.config.ts` | `serverExternalPackages: [...]` lists packages Node loads directly. This keeps Node dependencies such as the Azure exporter out of the bundled server code. The assignment's Microsoft entry is included. The installed Azure SDK is `@azure/monitor-opentelemetry`. |
| `apps/web/package.json` and `packages/log/package.json` | The web app owns startup and exporters. The shared logger depends on the trace and log APIs so every caller can keep using the same logger. |
| `pnpm-workspace.yaml` and `pnpm-lock.yaml` | The override selects one compatible PostgreSQL type version for instrumentation. The lockfile records the resolved versions. The workspace also marks protobufjs's optional install script as unnecessary. |
| `turbo.json` | `passThroughEnv` lets the development server receive the telemetry settings when started through Turbo. |
| `.env.example` | A leading `#` marks an example as a comment. Supply actual settings in your environment. Keep real Azure connection strings out of Git. |

## Choose a destination

| Setting | Effect |
| --- | --- |
| `TELEMETRY_TO_CONSOLE=1` | Print telemetry locally. This takes precedence if an Azure connection string is also present. |
| `APPLICATIONINSIGHTS_CONNECTION_STRING` | Send telemetry to the named Application Insights resource when console mode is off. |
| `OTEL_SERVICE_NAME` | Set the service name on exported telemetry, for example `studyorbit-web`. |
| Neither destination configured | Skip SDK startup. Existing Pino logging still works. |

## Read one line of TypeScript

```ts
const span = trace.getActiveSpan()?.spanContext();
```

1. `const span =` gives the result a local name.
2. `trace.getActiveSpan()` asks which operation is running right now.
3. `?.spanContext()` reads its identifiers if an operation exists. Otherwise the result is `undefined`.
4. The next line checks that the identifiers are valid before adding the trace ID to the log.

In `const { msg, level, time, ...fields } = JSON.parse(line)`, the braces pull named values out of the Pino record. The three dots collect remaining fields, such as the route, for the exported log. Pino uses numbers for log levels, so the severity table translates them to OpenTelemetry's levels.
