import { AppError } from '../../common/errors.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { authRepository as repo } from './auth.repository.ts';

// No one can hand out access they do not have themselves, or take over an account with more
// access than their own. Without these rules, anyone with users.update could make themselves
// (or a friend) Admin, and anyone with users.reset_password could take over an Admin's account.

type RoleWithPermissions = { name: string; permissions: { permissionKey: string }[] };

function missing(ctx: AuthedContext, keys: Iterable<string>) {
  return [...new Set(keys)].filter((key) => !ctx.user.permissions.has(key)).sort();
}

// Before giving someone roles, or adding permissions to a role.
export function assertCanGrant(ctx: AuthedContext, permissionKeys: Iterable<string>) {
  const lacking = missing(ctx, permissionKeys);
  if (lacking.length > 0) {
    throw new AppError(403, 'PRIVILEGE_ESCALATION', 'You cannot give access that you do not have yourself.', { missing: lacking });
  }
}

export function permissionsOf(roles: RoleWithPermissions[]) {
  return roles.flatMap((r) => r.permissions.map((p) => p.permissionKey));
}

// Before changing, resetting, unlocking, deactivating or logging out another user's account.
export async function assertCanManage(ctx: AuthedContext, target: { id: string; roles: { id: string }[] }, db: Db = prisma) {
  if (target.id === ctx.user.id) return;
  const roles = await repo.findRoles(ctx.user.hospitalId, target.roles.map((r) => r.id), db);
  const lacking = missing(ctx, permissionsOf(roles));
  if (lacking.length > 0) {
    throw new AppError(403, 'TARGET_MORE_PRIVILEGED', 'You cannot manage an account that has more access than your own.', { missing: lacking });
  }
}
