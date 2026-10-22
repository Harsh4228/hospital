import type { AuthUser } from '../../common/request-context.ts';
import { authRepository } from './auth.repository.ts';

// Short caches so authentication is not two database queries on every request. Changes made
// through this API clear them straight away; the TTL only bounds staleness if a change is made
// outside this process (another API instance, or SQL).
const TTL_MS = 30_000;
const users = new Map<string, { user: AuthUser | null; expiresAt: number }>();
const sessions = new Map<string, { active: boolean; expiresAt: number }>();

export async function loadSessionUser(userId: string): Promise<AuthUser | null> {
  const hit = users.get(userId);
  if (hit && hit.expiresAt > Date.now()) return hit.user;

  const row = await authRepository.findSessionUser(userId);
  const user: AuthUser | null =
    row && row.isActive
      ? {
          id: row.id,
          name: row.fullName,
          hospitalId: row.hospitalId,
          branchId: row.branchId,
          roleIds: row.roles.map((r) => r.roleId),
          // A user with several roles gets every permission any of them has.
          permissions: new Set(row.roles.flatMap((r) => r.role.permissions.map((p) => p.permissionKey))),
          mustChangePassword: row.mustChangePassword,
        }
      : null;
  users.set(userId, { user, expiresAt: Date.now() + TTL_MS });
  return user;
}

// A session is active while it has an unrevoked, unexpired refresh token.
export async function isSessionActive(sessionId: string): Promise<boolean> {
  const hit = sessions.get(sessionId);
  if (hit && hit.expiresAt > Date.now()) return hit.active;
  const active = await authRepository.isSessionActive(sessionId);
  sessions.set(sessionId, { active, expiresAt: Date.now() + TTL_MS });
  return active;
}

export function forgetUser(userId: string) {
  users.delete(userId);
}

export function forgetAllUsers() {
  users.clear();
}

// Call after ending any session, so its access tokens stop working now rather than in 30 s.
export function forgetSessions() {
  sessions.clear();
}
