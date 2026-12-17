import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["convex-test/**/*.test.ts"],
    environment: "edge-runtime",
    fileParallelism: false,
    // Full synthetic-payment and large-boundary suites have a cold-start path
    // that exceeded Vitest's 5s default once under serial Windows execution.
    // Keep each test bounded while allowing that measured initialization spike.
    testTimeout: 30_000,
  },
});
