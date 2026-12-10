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
      // Fixed here so a developer's backend/.env (for example lockout switched off) cannot change tests.
      LOGIN_MAX_FAILED_ATTEMPTS: '5',
      LOGIN_LOCK_MINUTES: '15',
    },
    restoreMocks: true,
  },
});
