import { isSpanContextValid, trace } from "@opentelemetry/api";
import { logs, SeverityNumber } from "@opentelemetry/api-logs";
import pino from "pino";

const level = process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "production" ? "info" : "debug");
const severity: Record<number, SeverityNumber> = {
  10: SeverityNumber.TRACE, 20: SeverityNumber.DEBUG, 30: SeverityNumber.INFO,
  40: SeverityNumber.WARN, 50: SeverityNumber.ERROR, 60: SeverityNumber.FATAL,
};

// Pino supplies one serialized, already-filtered record per write.
const telemetryStream = {
  write(line: string) {
    const { msg, level, time, ...fields } = JSON.parse(line);
    logs.getLogger("studyorbit").emit({
      body: msg,
      severityNumber: severity[level],
      severityText: pino.levels.labels[level],
      timestamp: new Date(time),
      attributes: fields,
    });
  },
};

const enabled = process.env.TELEMETRY_TO_CONSOLE === "1" || Boolean(process.env.APPLICATIONINSIGHTS_CONNECTION_STRING);
const stdout = pino.destination(1);
export const log = pino({
  level,
  mixin() {
    const span = trace.getActiveSpan()?.spanContext();
    return span && isSpanContextValid(span) ? { trace_id: span.traceId } : {};
  },
}, enabled ? pino.multistream([
  { level: "trace", stream: stdout },
  { level: "trace", stream: telemetryStream },
]) : stdout);
