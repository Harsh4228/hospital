import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import type { ListUsersQuery } from './auth.schemas.ts';
import { temporaryPasswordExpiresAt } from './passwords.ts';

// Never select password_hash except where a password is checked.
const userSelect = {
  id: true,
  hospitalId: true,
  branchId: true,
  email: true,
  fullName: true,
  phone: true,
  isActive: true,
  mustChangePassword: true,
  lastLoginAt: true,
  lockedUntil: true,
  failedLoginCount: true,
  passwordChangedAt: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  roles: { select: { role: { select: { id: true, key: true, name: true, isSystem: true } } } },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

// The API shape: roles as a flat list, sorted by name.
function toUser({ roles, ...user }: UserRow) {
  return {
    ...user,
    roles: roles.map((r) => r.role).sort((a, b) => a.name.localeCompare(b.name)),
    temporaryPasswordExpiresAt: temporaryPasswordExpiresAt(user),
  };
}

// The account states the users list can filter on.
function statusWhere(status: ListUsersQuery['status']): Prisma.UserWhereInput {
  const now = new Date();
  switch (status) {
    case 'active':
      return { isActive: true, mustChangePassword: false, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] };
    case 'locked':
      return { isActive: true, lockedUntil: { gt: now } };
    case 'password_pending':
      return { isActive: true, mustChangePassword: true };
    case 'deactivated':
      return { isActive: false };
    default:
      return {};
  }
}

export const authRepository = {
  // ---- Users ----

  async findUserForLogin(email: string, db: Db = prisma) {
    return db.user.findUnique({ where: { email } });
  },

  async findUserWithHash(id: string, db: Db = prisma) {
    return db.user.findUnique({ where: { id } });
  },

  // Everything authentication needs about a user, in one query.
  async findSessionUser(id: string) {
    return prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        fullName: true,
        hospitalId: true,
        branchId: true,
        isActive: true,
        mustChangePassword: true,
        roles: { select: { roleId: true, role: { select: { permissions: { select: { permissionKey: true } } } } } },
      },
    });
  },

  async findUser(hospitalId: string, id: string, db: Db = prisma) {
    const row = await db.user.findFirst({ where: { id, hospitalId }, select: userSelect });
    return row ? toUser(row) : null;
  },

  async listUsers(hospitalId: string, query: ListUsersQuery) {
    const where: Prisma.UserWhereInput = {
      hospitalId,
      ...(query.roleId ? { roles: { some: { roleId: query.roleId } } } : {}),
      isActive: query.isActive,
      ...statusWhere(query.status),
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        select: userSelect,
        orderBy: orderByFor<string, Prisma.UserOrderByWithRelationInput>(
          query.sort,
          {
            fullName: (d) => ({ fullName: d }),
            email: (d) => ({ email: d }),
            lastLoginAt: (d) => ({ lastLoginAt: { sort: d, nulls: 'last' } }),
          },
          [{ fullName: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.user.count({ where }),
    ]);
    return { rows: rows.map(toUser), total };
  },

  async createUser(data: Omit<Prisma.UserUncheckedCreateInput, 'roles'>, roleIds: string[], db: Db = prisma) {
    const row = await db.user.create({
      data: { ...data, roles: { create: roleIds.map((roleId) => ({ roleId, createdBy: data.createdBy })) } },
      select: userSelect,
    });
    return toUser(row);
  },

  // Pass expectedVersion for edits a person made on a screen; system updates (login counters,
  // password resets) do not check it but still bump the version.
  async updateUser(id: string, data: Prisma.UserUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return toUser(await db.user.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, select: userSelect }));
  },

  // Adds one in the database, so two wrong passwords at once cannot both read the same count.
  async addFailedLogin(id: string, db: Db = prisma) {
    const row = await db.user.update({ where: { id }, data: { failedLoginCount: { increment: 1 } }, select: { failedLoginCount: true } });
    return row.failedLoginCount;
  },

  // Replaces the user's roles.
  async setUserRoles(userId: string, roleIds: string[], actorId: string, db: Db) {
    await db.userRole.deleteMany({ where: { userId } });
    await db.userRole.createMany({ data: roleIds.map((roleId) => ({ userId, roleId, createdBy: actorId })) });
  },

  async findUserNames(hospitalId: string, ids: string[]) {
    return prisma.user.findMany({ where: { hospitalId, id: { in: ids } }, select: { id: true, fullName: true } });
  },

  // Active users of a branch holding a permission through any of their roles.
  async findUserIdsWithPermission(hospitalId: string, branchId: string, permissionKey: string, db: Db = prisma) {
    const rows = await db.user.findMany({
      where: { hospitalId, branchId, isActive: true, roles: { some: { role: { permissions: { some: { permissionKey } } } } } },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  },

  // Holds the role row until the transaction ends, so two requests that each remove an Admin
  // run one after the other and the second one sees the first one's change.
  async lockRole(roleId: string, db: Db) {
    await db.$queryRaw`SELECT id FROM auth.auth_role WHERE id = ${roleId}::uuid FOR UPDATE`;
  },

  async countActiveUsersWithRole(roleId: string, db: Db = prisma) {
    return db.user.count({ where: { isActive: true, roles: { some: { roleId } } } });
  },

  // ---- Roles ----

  async listRoles(hospitalId: string) {
    return prisma.role.findMany({
      where: { hospitalId },
      orderBy: { name: 'asc' },
      include: {
        permissions: { select: { permissionKey: true }, orderBy: { permissionKey: 'asc' } },
        _count: { select: { users: { where: { user: { isActive: true } } } } },
      },
    });
  },

  async findRole(hospitalId: string, id: string, db: Db = prisma) {
    return db.role.findFirst({
      where: { id, hospitalId },
      include: { permissions: { select: { permissionKey: true } } },
    });
  },

  // Roles of this hospital with these ids, with their permissions. Missing ids are left out.
  async findRoles(hospitalId: string, ids: string[], db: Db = prisma) {
    return db.role.findMany({
      where: { hospitalId, id: { in: ids } },
      include: { permissions: { select: { permissionKey: true } } },
    });
  },

  async replaceRolePermissions(roleId: string, keys: string[], userId: string, db: Db, expectedVersion?: number) {
    await db.rolePermission.deleteMany({ where: { roleId } });
    await db.rolePermission.createMany({ data: keys.map((permissionKey) => ({ roleId, permissionKey, createdBy: userId })) });
    await db.role.update({ where: { id: roleId, ...versionWhere(expectedVersion) }, data: { updatedBy: userId, ...bumpVersion } });
  },

  // ---- Refresh tokens ----

  async createRefreshToken(data: Prisma.RefreshTokenUncheckedCreateInput, db: Db = prisma) {
    return db.refreshToken.create({ data });
  },

  async findRefreshToken(tokenHash: string) {
    return prisma.refreshToken.findUnique({ where: { tokenHash } });
  },

  // ---- Sessions (one refresh token family = one login on one device) ----

  async isSessionActive(familyId: string) {
    const token = await prisma.refreshToken.findFirst({ where: { familyId, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true } });
    return token !== null;
  },

  // The user's live sessions: the current token of each family, and when the family started.
  async listActiveSessions(userId: string) {
    const current = await prisma.refreshToken.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (current.length === 0) return [];
    const starts = await prisma.refreshToken.groupBy({
      by: ['familyId'],
      where: { familyId: { in: current.map((t) => t.familyId) } },
      _min: { createdAt: true },
    });
    const startedAt = new Map(starts.map((g) => [g.familyId, g._min.createdAt]));
    return current.map((t) => ({
      id: t.familyId,
      startedAt: startedAt.get(t.familyId) ?? t.createdAt,
      lastActiveAt: t.createdAt,
      expiresAt: t.expiresAt,
      ip: t.ip,
      userAgent: t.userAgent,
    }));
  },

  // Ends one session of this user. Returns false if it was not theirs or already over.
  async revokeSession(userId: string, familyId: string, db: Db = prisma) {
    const { count } = await db.refreshToken.updateMany({ where: { userId, familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    return count > 0;
  },

  // Returns false when another request revoked it first.
  async revokeRefreshToken(id: string, db: Db = prisma) {
    const { count } = await db.refreshToken.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
    return count === 1;
  },

  async revokeFamily(familyId: string, db: Db = prisma) {
    return db.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  },

  async revokeAllForUser(userId: string, exceptFamilyId: string | null, db: Db = prisma) {
    return db.refreshToken.updateMany({
      where: { userId, revokedAt: null, ...(exceptFamilyId ? { familyId: { not: exceptFamilyId } } : {}) },
      data: { revokedAt: new Date() },
    });
  },
};

export type UserRecord = NonNullable<Awaited<ReturnType<typeof authRepository.findUser>>>;
