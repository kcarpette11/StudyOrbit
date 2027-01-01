export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.TELEMETRY_TO_CONSOLE !== "1" && !process.env.APPLICATIONINSIGHTS_CONNECTION_STRING) return;

  const { startTelemetry } = await import("./instrumentation.node");
  await startTelemetry();
}
