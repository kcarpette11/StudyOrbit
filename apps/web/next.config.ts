import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite ships WASM; let Node load it directly instead of bundling.
  serverExternalPackages: [
    "@electric-sql/pglite", "pglite-prisma-adapter",
    "@microsoft/opentelemetry", "@azure/monitor-opentelemetry",
    "@opentelemetry/api", "@opentelemetry/sdk-node", "@opentelemetry/sdk-logs",
    "@opentelemetry/sdk-trace-base", "@opentelemetry/api-logs",
    "@prisma/instrumentation",
    "pino", "pg",
  ],
  // Self-contained server bundle for the container image (see docs/specs/deploy.md).
  output: "standalone",
  outputFileTracingRoot: path.resolve(process.cwd(), "../.."),
};

export default nextConfig;