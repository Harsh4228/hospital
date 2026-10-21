import type { AuthUser } from '../../common/request-context.ts';
import { authRepository } from './auth.repository.ts';

// A short cache of who each user is and what their role allows, so authentication is not a
// database query on every request. Changes to users and roles clear it straight away; the TTL
// only bounds staleness if a change is made outside this process.
const TTL_MS = 30_000;
const cache = new Map<string, { user: AuthUser | null; expiresAt: number }>();

export async function loadSessionUser(userId: string): Promise<AuthUser | null> {
  const hit = cache.get(userId);
  if (hit && hit.expiresAt > Date.now()) return hit.user;

  const row = await authRepository.findSessionUser(userId);
  const user: AuthUser | null =
    row && row.isActive
      ? {
          id: row.id,
          name: row.fullName,
          hospitalId: row.hospitalId,
          branchId: row.branchId,
          roleId: row.roleId,
          permissions: new Set(row.role.permissions.map((p) => p.permissionKey)),
          mustChangePassword: row.mustChangePassword,
        }
      : null;
  cache.set(userId, { user, expiresAt: Date.now() + TTL_MS });
  return user;
}

export function forgetUser(userId: string) {
  cache.delete(userId);
}

export function forgetAllUsers() {
  cache.clear();
}
