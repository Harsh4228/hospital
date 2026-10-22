import { prisma, type Db, type Prisma } from '../../database/client.ts';
import { skipTake } from '../../common/pagination.ts';
import type { ListUsersQuery } from './auth.schemas.ts';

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
  createdAt: true,
  updatedAt: true,
  roleId: true,
  role: { select: { id: true, key: true, name: true } },
} satisfies Prisma.UserSelect;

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
    return db.user.findUnique({ where: { email }, include: { role: { select: { id: true, key: true, name: true } } } });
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
        roleId: true,
        isActive: true,
        mustChangePassword: true,
        role: { select: { permissions: { select: { permissionKey: true } } } },
      },
    });
  },

  async findUser(hospitalId: string, id: string, db: Db = prisma) {
    return db.user.findFirst({ where: { id, hospitalId }, select: userSelect });
  },

  async listUsers(hospitalId: string, query: ListUsersQuery) {
    const where: Prisma.UserWhereInput = {
      hospitalId,
      roleId: query.roleId,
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
      prisma.user.findMany({ where, select: userSelect, orderBy: { fullName: 'asc' }, ...skipTake(query) }),
      prisma.user.count({ where }),
    ]);
    return { rows, total };
  },

  async createUser(data: Prisma.UserUncheckedCreateInput, db: Db = prisma) {
    return db.user.create({ data, select: userSelect });
  },

  async updateUser(id: string, data: Prisma.UserUncheckedUpdateInput, db: Db = prisma) {
    return db.user.update({ where: { id }, data, select: userSelect });
  },

  async findUserNames(hospitalId: string, ids: string[]) {
    return prisma.user.findMany({ where: { hospitalId, id: { in: ids } }, select: { id: true, fullName: true } });
  },

  async countActiveUsersWithRole(roleId: string, db: Db = prisma) {
    return db.user.count({ where: { roleId, isActive: true } });
  },

  // ---- Roles ----

  async listRoles(hospitalId: string) {
    return prisma.role.findMany({
      where: { hospitalId },
      orderBy: { name: 'asc' },
      include: {
        permissions: { select: { permissionKey: true }, orderBy: { permissionKey: 'asc' } },
        _count: { select: { users: { where: { isActive: true } } } },
      },
    });
  },

  async findRole(hospitalId: string, id: string, db: Db = prisma) {
    return db.role.findFirst({
      where: { id, hospitalId },
      include: { permissions: { select: { permissionKey: true } } },
    });
  },

  async replaceRolePermissions(roleId: string, keys: string[], userId: string, db: Db) {
    await db.rolePermission.deleteMany({ where: { roleId } });
    await db.rolePermission.createMany({ data: keys.map((permissionKey) => ({ roleId, permissionKey, createdBy: userId })) });
    await db.role.update({ where: { id: roleId }, data: { updatedBy: userId } });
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
