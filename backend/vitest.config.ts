import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/hospital_test',
      JWT_ACCESS_SECRET: 'test-secret-that-is-at-least-32-characters-long',
      FIELD_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      STORAGE_LOCAL_DIR: 'test-uploads',
    },
    restoreMocks: true,
  },
});
