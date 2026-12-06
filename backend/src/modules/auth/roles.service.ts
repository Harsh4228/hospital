import { auditService } from '../../audit/index.ts';
import { badRequest, businessRule, notFound } from '../../common/errors.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { prisma } from '../../database/client.ts';
import { assertCanGrant } from './access-guard.ts';
import { authRepository as repo } from './auth.repository.ts';
import { isPermission, PERMISSIONS } from './permissions.ts';
import { forgetAllUsers } from './session-cache.ts';

export const rolesService = {
  async list(ctx: AuthedContext) {
    const roles = await repo.listRoles(ctx.user.hospitalId);
    return {
      data: roles.map(({ permissions, _count, ...role }) => ({
        ...role,
        permissions: permissions.map((p) => p.permissionKey),
        activeUserCount: _count.users,
      })),
    };
  },

  // The catalog comes from code, so the UI always shows exactly what the API enforces.
  listPermissions() {
    return {
      data: Object.entries(PERMISSIONS).map(([key, { module, description }]) => ({ key, module, description })),
    };
  },

  async updatePermissions(ctx: AuthedContext, roleId: string, permissions: string[], version: number) {
    const unknown = permissions.filter((key) => !isPermission(key));
    if (unknown.length > 0) throw badRequest('Unknown permissions.', { unknown });
    const wanted = [...new Set(permissions)].sort();

    const result = await prisma.$transaction(async (tx) => {
      const role = await repo.findRole(ctx.user.hospitalId, roleId, tx);
      if (!role) throw notFound('Role');
      if (role.isSystem) throw businessRule('SYSTEM_ROLE_LOCKED', `${role.name} always has every permission and cannot be edited.`);
      // Editing your own role could lock you out (or widen your own access); someone else must do it.
      if (ctx.user.roleIds.includes(role.id)) throw businessRule('OWN_ROLE_LOCKED', `You hold the ${role.name} role, so someone else has to change its permissions.`);
      assertVersion('role', role, version);

      const current = new Set(role.permissions.map((p) => p.permissionKey));
      const added = wanted.filter((key) => !current.has(key));
      const removed = [...current].filter((key) => !wanted.includes(key)).sort();
      assertCanGrant(ctx, added);
      if (added.length === 0 && removed.length === 0) return { ...role, permissions: wanted };

      await repo.replaceRolePermissions(role.id, wanted, ctx.user.id, tx, version);
      await auditService.record(
        ctx,
        {
          action: 'permissions_change',
          entity: 'role',
          entityId: role.id,
          summary: `Changed permissions of ${role.name}: ${added.length} added, ${removed.length} removed`,
          changes: { permissions: { from: [...current].sort(), to: wanted } },
        },
        tx,
      );
      return { ...role, version: role.version + 1, permissions: wanted };
    });
    forgetAllUsers();
    return result;
  },
};
