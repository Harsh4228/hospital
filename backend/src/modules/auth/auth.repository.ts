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
  createdAt: true,
  updatedAt: true,
  roleId: true,
  role: { select: { id: true, key: true, name: true } },
} satisfies Prisma.UserSelect;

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
