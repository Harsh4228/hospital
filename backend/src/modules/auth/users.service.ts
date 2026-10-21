import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, forbidden, notFound } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { authRepository as repo, type UserRecord } from './auth.repository.ts';
import type { CreateUserInput, ListUsersQuery, UpdateUserInput } from './auth.schemas.ts';
import { hashPassword } from './passwords.ts';
import { forgetUser } from './session-cache.ts';

const USER_FIELDS = ['email', 'fullName', 'phone', 'roleId', 'isActive'] as const;

async function userOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const user = await repo.findUser(ctx.user.hospitalId, id, db);
  if (!user) throw notFound('User');
  return user;
}

async function roleOrThrow(ctx: AuthedContext, roleId: string, db: Db) {
  const role = await repo.findRole(ctx.user.hospitalId, roleId, db);
  if (!role) throw businessRule('INVALID_ROLE', 'Choose a role that exists.');
  return role;
}

// The hospital must always keep at least one active user with the Admin role.
async function assertNotLastAdmin(user: UserRecord, db: Db) {
  const role = await repo.findRole(user.hospitalId, user.roleId, db);
  if (role?.isSystem && user.isActive && (await repo.countActiveUsersWithRole(role.id, db)) <= 1) {
    throw businessRule('LAST_ADMIN', `${user.fullName} is the only active Admin. Make someone else an Admin first.`);
  }
}

export const usersService = {
  async list(ctx: AuthedContext, query: ListUsersQuery) {
    const { rows, total } = await repo.listUsers(ctx.user.hospitalId, query);
    return toPage(rows, total, query);
  },

  get(ctx: AuthedContext, id: string) {
    return userOrThrow(ctx, id);
  },

  async create(ctx: AuthedContext, input: CreateUserInput) {
    const passwordHash = await hashPassword(input.temporaryPassword);
    return prisma.$transaction(async (tx) => {
      const role = await roleOrThrow(ctx, input.roleId, tx);
      const user = await repo.createUser(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          email: input.email,
          fullName: input.fullName,
          phone: input.phone,
          roleId: role.id,
          passwordHash,
          mustChangePassword: true,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'user', entityId: user.id, summary: `Created user ${user.fullName} as ${role.name}` }, tx);
      return user;
    });
  },

  async update(ctx: AuthedContext, id: string, input: UpdateUserInput) {
    const result = await prisma.$transaction(async (tx) => {
      const before = await userOrThrow(ctx, id, tx);
      const deactivating = input.isActive === false && before.isActive;
      const reactivating = input.isActive === true && !before.isActive;
      const changingRole = input.roleId !== undefined && input.roleId !== before.roleId;

      const editingDetails = USER_FIELDS.some((field) => field !== 'isActive' && input[field] !== undefined);
      if (editingDetails && !ctx.user.permissions.has('users.update')) throw forbidden();
      if ((deactivating || reactivating) && !ctx.user.permissions.has('users.deactivate')) throw forbidden();
      if (id === ctx.user.id && (deactivating || changingRole)) {
        throw businessRule('CANNOT_CHANGE_SELF', 'You cannot deactivate yourself or change your own role.');
      }
      if (changingRole) await roleOrThrow(ctx, input.roleId!, tx);
      if (deactivating || changingRole) await assertNotLastAdmin(before, tx);

      const after = await repo.updateUser(id, { ...input, updatedBy: ctx.user.id }, tx);
      if (deactivating) await repo.revokeAllForUser(id, null, tx);

      const changes = diffChanges(before, after, USER_FIELDS);
      if (changes) {
        const action = deactivating ? 'deactivate' : reactivating ? 'reactivate' : 'update';
        await auditService.record(ctx, { action, entity: 'user', entityId: id, summary: `Updated user ${after.fullName}`, changes }, tx);
      }
      return after;
    });
    forgetUser(id);
    return result;
  },

  // Sets a temporary password the user must change at next login. Also unlocks the account
  // and logs the user out everywhere.
  async resetPassword(ctx: AuthedContext, id: string, temporaryPassword: string) {
    const passwordHash = await hashPassword(temporaryPassword);
    await prisma.$transaction(async (tx) => {
      const user = await userOrThrow(ctx, id, tx);
      await repo.updateUser(
        id,
        { passwordHash, mustChangePassword: true, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null, updatedBy: ctx.user.id },
        tx,
      );
      await repo.revokeAllForUser(id, null, tx);
      await auditService.record(ctx, { action: 'password_reset', entity: 'user', entityId: id, summary: `Reset password for ${user.fullName}` }, tx);
    });
    forgetUser(id);
  },
};
