export async function startTelemetry() {
  if (process.env.TELEMETRY_TO_CONSOLE === "1") {
    const { NodeSDK } = await import("@opentelemetry/sdk-node");
    const { ConsoleSpanExporter } = await import("@opentelemetry/sdk-trace-base");
    const { ConsoleLogRecordExporter, SimpleLogRecordProcessor } = await import("@opentelemetry/sdk-logs");

    new NodeSDK({
      serviceName: process.env.OTEL_SERVICE_NAME ?? "studyorbit-web",
      traceExporter: new ConsoleSpanExporter(),
      logRecordProcessors: [new SimpleLogRecordProcessor({ exporter: new ConsoleLogRecordExporter() })],
      metricReaders: [],
    }).start();
  } else {
    const { useAzureMonitor } = await import("@azure/monitor-opentelemetry");
    useAzureMonitor({
      azureMonitorExporterOptions: { connectionString: process.env.APPLICATIONINSIGHTS_CONNECTION_STRING },
    });
    // Prisma runs pg queries inside its engine, outside the request's context;
    // its own instrumentation keeps query spans in the request trace.
    // Loaded with require: Next's ESM wrapper for external packages breaks its imports.
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    const { PrismaInstrumentation } = require("@prisma/instrumentation") as typeof import("@prisma/instrumentation");
    const { trace } = await import("@opentelemetry/api");
    const prisma = new PrismaInstrumentation();
    prisma.setTracerProvider(trace.getTracerProvider());
    prisma.enable();
  }
}
