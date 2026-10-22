import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, forbidden, notFound } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { authRepository as repo, type UserRecord } from './auth.repository.ts';
import type { CreateUserInput, ListUsersQuery, UpdateUserInput } from './auth.schemas.ts';
import { hashPassword } from './passwords.ts';
import { forgetSessions, forgetUser } from './session-cache.ts';
import { generateTemporaryPassword } from './tokens.ts';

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

// Runs fn in the caller's transaction, or in a new one.
function inTransaction<T>(db: Db | undefined, fn: (tx: Db) => Promise<T>): Promise<T> {
  return db ? fn(db) : prisma.$transaction((tx) => fn(tx));
}

export const usersService = {
  async list(ctx: AuthedContext, query: ListUsersQuery) {
    const { rows, total } = await repo.listUsers(ctx.user.hospitalId, query);
    return toPage(rows, total, query);
  },

  get(ctx: AuthedContext, id: string) {
    return userOrThrow(ctx, id);
  },

  // For other modules: who recorded something, by user id (created_by / updated_by).
  async names(ctx: AuthedContext, ids: (string | null)[]) {
    const unique = [...new Set(ids.filter((id): id is string => id !== null))];
    if (unique.length === 0) return new Map<string, string>();
    const rows = await repo.findUserNames(ctx.user.hospitalId, unique);
    return new Map(rows.map((u) => [u.id, u.fullName]));
  },

  // Creates a login account. Without a temporary password one is generated; it is returned once
  // and never stored in clear. Pass a transaction to create the account as part of a larger change
  // (the staff module does, to create and link in one step).
  async create(ctx: AuthedContext, input: CreateUserInput, db?: Db) {
    const temporaryPassword = input.temporaryPassword ?? generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    const user = await inTransaction(db, async (tx) => {
      const role = await roleOrThrow(ctx, input.roleId, tx);
      const created = await repo.createUser(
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
      await auditService.record(ctx, { action: 'create', entity: 'user', entityId: created.id, summary: `Created login for ${created.fullName} as ${role.name}` }, tx);
      return created;
    });
    return { ...user, ...(input.temporaryPassword ? {} : { temporaryPassword }) };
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
    forgetSessions();
    return result;
  },

  // Sets a temporary password the user must change at next login, unlocks the account and logs
  // the user out everywhere. Without a password one is generated and returned once.
  async resetPassword(ctx: AuthedContext, id: string, temporaryPassword?: string) {
    const password = temporaryPassword ?? generateTemporaryPassword();
    const passwordHash = await hashPassword(password);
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
    forgetSessions();
    return temporaryPassword ? {} : { temporaryPassword: password };
  },

  // Clears a lockout after too many wrong passwords, keeping the current password.
  async unlock(ctx: AuthedContext, id: string) {
    return prisma.$transaction(async (tx) => {
      const user = await userOrThrow(ctx, id, tx);
      const after = await repo.updateUser(id, { failedLoginCount: 0, lockedUntil: null, updatedBy: ctx.user.id }, tx);
      await auditService.record(ctx, { action: 'update', entity: 'user', entityId: id, summary: `Unlocked ${user.fullName}`, changes: { lockedUntil: { from: user.lockedUntil?.toISOString() ?? null, to: null } } }, tx);
      return after;
    });
  },

  // ---- Sessions (where the user is logged in) ----

  async listSessions(ctx: AuthedContext, id: string) {
    await userOrThrow(ctx, id);
    const sessions = await repo.listActiveSessions(id);
    return { data: sessions.map((s) => ({ ...s, current: s.id === ctx.sessionId })) };
  },

  async endSession(ctx: AuthedContext, id: string, sessionId: string) {
    const user = await userOrThrow(ctx, id);
    const ended = await prisma.$transaction(async (tx) => {
      const done = await repo.revokeSession(id, sessionId, tx);
      if (done) await auditService.record(ctx, { action: 'logout', entity: 'user', entityId: id, summary: `Ended a session of ${user.fullName}` }, tx);
      return done;
    });
    if (!ended) throw notFound('Session');
    forgetSessions();
  },

  // Logs the user out on every device. Their password stays the same.
  async endAllSessions(ctx: AuthedContext, id: string) {
    const user = await userOrThrow(ctx, id);
    await prisma.$transaction(async (tx) => {
      await repo.revokeAllForUser(id, null, tx);
      await auditService.record(ctx, { action: 'logout', entity: 'user', entityId: id, summary: `Logged ${user.fullName} out everywhere` }, tx);
    });
    forgetSessions();
  },
};
