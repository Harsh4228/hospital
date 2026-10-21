import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/hospita_test',
      JWT_ACCESS_SECRET: 'test-secret-that-is-at-least-32-characters-long',
    },
    restoreMocks: true,
  },
});
