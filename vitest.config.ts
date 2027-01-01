import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Web route handlers import `@/lib/...` (apps/web/tsconfig.json paths).
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./apps/web", import.meta.url)),
      "@project/auth": fileURLToPath(new URL("./packages/auth/src/index.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // next-auth imports next/server without the .js extension. Inlining it lets
    // the root integration suite load the real package instead of crashing.
    server: { deps: { inline: ["next-auth"] } },
  },
});
