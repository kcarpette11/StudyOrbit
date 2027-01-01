// Component tests for the web app. jsdom gives React a browser-like DOM so
// Testing Library can find elements the way assistive tech does: by role and
// accessible name.
import { defineConfig } from "vitest/config";

export default defineConfig({
  // tsconfig says `jsx: "preserve"` because Next compiles JSX itself; tests
  // have no Next, so compile it here with the automatic React runtime.
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "jsdom",
    include: ["**/*.test.tsx"],
    exclude: ["node_modules/**", ".next/**"],
  },
});
