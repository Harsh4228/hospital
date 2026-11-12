import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig } from "vitest/config";

// Component and unit tests (decision 0015): jsdom, Testing Library, no browser or API needed.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["{app,features,providers,shared}/**/*.test.{ts,tsx}"],
    // Playwright specs (e2e/) run with `npm run test:e2e`, not here.
    exclude: [...configDefaults.exclude, "e2e/**"],
    setupFiles: ["./vitest.setup.ts"],
    restoreMocks: true,
    // The first test in a file also loads its modules; on a busy machine or CI runner that alone
    // can pass 5 s. Async queries wait up to 5 s (vitest.setup.ts), so give a test 20.
    testTimeout: 20_000,
  },
});
