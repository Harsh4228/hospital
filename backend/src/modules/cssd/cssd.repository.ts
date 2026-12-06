import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { Prisma } from '../../database/generated/client.ts';
import type { ListCyclesQuery, ListSetsQuery, SetStatus } from './cssd.schemas.ts';

const cycleInclude = {
  sets: { orderBy: { createdAt: 'asc' }, include: { set: true } },
} as const satisfies Prisma.CssdCycleInclude;
export type CycleRow = Prisma.CssdCycleGetPayload<{ include: typeof cycleInclude }>;

export const cssdRepository = {
  // ---- Sets ------------------------------------------------------------------------------------

  async listSets(branchId: string, query: ListSetsQuery, now: Date) {
    const where: Prisma.CssdSetWhereInput = { branchId, status: query.status, ...(query.includeInactive ? {} : { isActive: true }) };
    if (query.expired) Object.assign(where, { status: 'AVAILABLE', sterileUntil: { lte: now } });
    if (query.search) {
      where.OR = [{ code: { contains: query.search, mode: 'insensitive' } }, { name: { contains: query.search, mode: 'insensitive' } }];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.cssdSet.findMany({
        where,
        orderBy: orderByFor<string, Prisma.CssdSetOrderByWithRelationInput>(
          query.sort,
          {
            code: (d) => ({ code: d }),
            name: (d) => ({ name: d }),
            sterileUntil: (d) => ({ sterileUntil: { sort: d, nulls: 'last' } }),
            updatedAt: (d) => ({ updatedAt: d }),
          },
          [{ code: 'asc' }, { id: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.cssdSet.count({ where }),
    ]);
    return { rows, total };
  },
  async findSet(branchId: string, id: string, db: Db = prisma) {
    return db.cssdSet.findFirst({ where: { branchId, id } });
  },
  async findSetByCode(branchId: string, code: string, db: Db = prisma) {
    return db.cssdSet.findFirst({ where: { branchId, code } });
  },
  async findSets(branchId: string, ids: string[], db: Db = prisma) {
    return db.cssdSet.findMany({ where: { branchId, id: { in: ids } } });
  },
  async createSet(data: Prisma.CssdSetUncheckedCreateInput, db: Db) {
    return db.cssdSet.create({ data });
  },
  async updateSet(id: string, data: Prisma.CssdSetUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.cssdSet.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },
  // Moves the sets only if each is still in one of the given states; returns how many moved, so
  // a set taken by someone else in between makes the count short and the caller rolls back.
  async moveSets(ids: string[], from: Prisma.CssdSetWhereInput, data: Prisma.CssdSetUncheckedUpdateManyInput, db: Db) {
    const { count } = await db.cssdSet.updateMany({ where: { id: { in: ids }, ...from }, data: { ...data, ...bumpVersion } });
    return count;
  },
  // Sets whose last cycle is this one, in the given states.
  async setsOfCycle(cycleId: string, statuses: SetStatus[], db: Db) {
    return db.cssdSet.findMany({ where: { lastCycleId: cycleId, status: { in: statuses } } });
  },

  // ---- Issues ----------------------------------------------------------------------------------

  async createIssue(data: Prisma.CssdIssueUncheckedCreateInput, db: Db) {
    return db.cssdIssue.create({ data });
  },
  async openIssue(setId: string, db: Db) {
    return db.cssdIssue.findFirst({ where: { setId, returnedAt: null }, orderBy: { issuedAt: 'desc' } });
  },
  async closeIssue(id: string, data: Prisma.CssdIssueUncheckedUpdateInput, db: Db) {
    return db.cssdIssue.update({ where: { id }, data });
  },
  async issuesOfSet(setId: string, take = 20) {
    return prisma.cssdIssue.findMany({ where: { setId }, orderBy: { issuedAt: 'desc' }, take });
  },

  // ---- Cycles ----------------------------------------------------------------------------------

  async createCycle(data: Prisma.CssdCycleUncheckedCreateInput, db: Db) {
    return db.cssdCycle.create({ data, include: cycleInclude });
  },
  async findCycle(branchId: string, id: string, db: Db = prisma) {
    return db.cssdCycle.findFirst({ where: { branchId, id }, include: cycleInclude });
  },
  async updateCycle(id: string, data: Prisma.CssdCycleUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.cssdCycle.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: cycleInclude });
  },
  async cycleNumbers(ids: string[]) {
    if (ids.length === 0) return new Map<string, string>();
    const rows = await prisma.cssdCycle.findMany({ where: { id: { in: ids } }, select: { id: true, cycleNumber: true } });
    return new Map(rows.map((r) => [r.id, r.cycleNumber]));
  },
  async listCycles(branchId: string, query: ListCyclesQuery) {
    const where: Prisma.CssdCycleWhereInput = { branchId, status: query.status };
    if (query.search) {
      where.OR = [
        { cycleNumber: { contains: query.search, mode: 'insensitive' } },
        { sterilizerName: { contains: query.search, mode: 'insensitive' } },
        { loadNumber: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.cssdCycle.findMany({
        where,
        orderBy: orderByFor<string, Prisma.CssdCycleOrderByWithRelationInput>(
          query.sort,
          { startedAt: (d) => ({ startedAt: d }), cycleNumber: (d) => ({ cycleNumber: d }) },
          [{ startedAt: 'desc' }, { id: 'desc' }],
        ),
        include: cycleInclude,
        ...skipTake(query),
      }),
      prisma.cssdCycle.count({ where }),
    ]);
    return { rows, total };
  },
};
