import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListProblemsQuery } from './emr.schemas.ts';

export const emrRepository = {
  async createProblem(data: Prisma.EmrProblemUncheckedCreateInput, db: Db) {
    return db.emrProblem.create({ data });
  },

  async findProblem(hospitalId: string, patientId: string, id: string, db: Db = prisma) {
    return db.emrProblem.findFirst({ where: { hospitalId, patientId, id } });
  },

  async updateProblem(id: string, data: Prisma.EmrProblemUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.emrProblem.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // Entries in error last, then active before resolved, newest onset first.
  async listProblems(hospitalId: string, patientId: string, query: ListProblemsQuery) {
    const where: Prisma.EmrProblemWhereInput = { hospitalId, patientId, status: query.status };
    if (query.search) {
      where.OR = [{ title: { contains: query.search, mode: 'insensitive' } }, { icd10Code: { contains: query.search, mode: 'insensitive' } }];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.emrProblem.findMany({
        where,
        orderBy: orderByFor<string, Prisma.EmrProblemOrderByWithRelationInput>(
          query.sort,
          {
            onsetDate: (d) => ({ onsetDate: { sort: d, nulls: 'last' } }),
            title: (d) => ({ title: d }),
            createdAt: (d) => ({ createdAt: d }),
          },
          [{ enteredInError: 'asc' }, { status: 'asc' }, { onsetDate: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.emrProblem.count({ where }),
    ]);
    return { rows, total };
  },

  async activeProblems(hospitalId: string, patientId: string) {
    return prisma.emrProblem.findMany({
      where: { hospitalId, patientId, status: 'ACTIVE', enteredInError: false },
      orderBy: [{ onsetDate: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 50,
    });
  },

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.emrProblem.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
