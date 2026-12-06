import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListAnnouncementsQuery, ListBackupsQuery } from './sysadmin.schemas.ts';

export const sysadminRepository = {
  // ---- System checks ---------------------------------------------------------------------------

  async ping() {
    await prisma.$queryRaw`SELECT 1`;
  },

  async lastMigration() {
    const rows = await prisma.$queryRaw<{ name: string; finishedAt: Date | null }[]>`
      SELECT migration_name AS "name", finished_at AS "finishedAt"
      FROM public._prisma_migrations
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
      ORDER BY finished_at DESC, migration_name DESC
      LIMIT 1`;
    return rows[0] ?? null;
  },

  // ---- Announcements ---------------------------------------------------------------------------

  async createAnnouncement(data: Prisma.SysadminAnnouncementUncheckedCreateInput, db: Db) {
    return db.sysadminAnnouncement.create({ data });
  },

  async findAnnouncement(hospitalId: string, id: string, db: Db = prisma) {
    return db.sysadminAnnouncement.findFirst({ where: { hospitalId, id, deletedAt: null } });
  },

  async updateAnnouncement(id: string, data: Prisma.SysadminAnnouncementUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.sysadminAnnouncement.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listAnnouncements(hospitalId: string, query: ListAnnouncementsQuery, now: Date) {
    const where: Prisma.SysadminAnnouncementWhereInput = { hospitalId, deletedAt: null, kind: query.kind };
    if (query.state === 'ACTIVE') Object.assign(where, { startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] });
    if (query.state === 'SCHEDULED') where.startsAt = { gt: now };
    if (query.state === 'ENDED') where.endsAt = { lte: now };
    if (query.search) where.AND = [{ OR: [{ title: { contains: query.search, mode: 'insensitive' } }, { message: { contains: query.search, mode: 'insensitive' } }] }];
    const [rows, total] = await prisma.$transaction([
      prisma.sysadminAnnouncement.findMany({
        where,
        orderBy: orderByFor<string, Prisma.SysadminAnnouncementOrderByWithRelationInput>(
          query.sort,
          { startsAt: (d) => ({ startsAt: d }), createdAt: (d) => ({ createdAt: d }) },
          [{ startsAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.sysadminAnnouncement.count({ where }),
    ]);
    return { rows, total };
  },

  // Live now, for everyone or for any of these role keys. Most severe first.
  async activeAnnouncements(hospitalId: string, roleKeys: string[], now: Date) {
    return prisma.sysadminAnnouncement.findMany({
      where: {
        hospitalId,
        deletedAt: null,
        startsAt: { lte: now },
        AND: [
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          { OR: [{ audienceRoleKeys: { isEmpty: true } }, { audienceRoleKeys: { hasSome: roleKeys } }] },
        ],
      },
      orderBy: [{ severity: 'desc' }, { startsAt: 'desc' }],
      take: 20,
    });
  },

  // ---- Backups ---------------------------------------------------------------------------------

  async createBackup(data: Prisma.SysadminBackupRunUncheckedCreateInput, db: Db) {
    return db.sysadminBackupRun.create({ data });
  },

  async listBackups(hospitalId: string, query: ListBackupsQuery) {
    const where: Prisma.SysadminBackupRunWhereInput = { hospitalId, type: query.type, status: query.status };
    if (query.search) where.OR = [{ location: { contains: query.search, mode: 'insensitive' } }, { note: { contains: query.search, mode: 'insensitive' } }];
    const [rows, total] = await prisma.$transaction([
      prisma.sysadminBackupRun.findMany({
        where,
        orderBy: orderByFor<string, Prisma.SysadminBackupRunOrderByWithRelationInput>(query.sort, { ranAt: (d) => ({ ranAt: d }) }, [{ ranAt: 'desc' }, { id: 'desc' }]),
        ...skipTake(query),
      }),
      prisma.sysadminBackupRun.count({ where }),
    ]);
    return { rows, total };
  },

  async lastSuccessfulBackup(hospitalId: string) {
    return prisma.sysadminBackupRun.findFirst({ where: { hospitalId, status: 'SUCCESS', type: { in: ['FULL', 'INCREMENTAL'] } }, orderBy: { ranAt: 'desc' } });
  },

  async lastRestoreTest(hospitalId: string) {
    return prisma.sysadminBackupRun.findFirst({ where: { hospitalId, type: 'RESTORE_TEST' }, orderBy: { ranAt: 'desc' } });
  },
};
