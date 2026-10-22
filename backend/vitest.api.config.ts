import { defineConfig } from 'vitest/config';

// The API tests: against a running API and database (see src/api.api-test.ts).
export default defineConfig({
  test: {
    include: ['src/**/*.api-test.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
