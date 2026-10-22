import type { AuthedContext } from '../common/request-context.ts';

export const HOSPITAL_ID = '00000000-0000-7000-8000-000000000001';
export const BRANCH_ID = '00000000-0000-7000-8000-000000000002';
export const ADMIN_ID = '00000000-0000-7000-8000-0000000000a1';

export function makeCtx(permissions: string[] = [], overrides: Partial<AuthedContext['user']> = {}): AuthedContext {
  return {
    requestId: 'test-request',
    ip: '127.0.0.1',
    userAgent: 'vitest',
    sessionId: null,
    user: {
      id: ADMIN_ID,
      name: 'Test Admin',
      hospitalId: HOSPITAL_ID,
      branchId: BRANCH_ID,
      roleIds: ['00000000-0000-7000-8000-0000000000r1'],
      permissions: new Set(permissions),
      mustChangePassword: false,
      ...overrides,
    },
  };
}
