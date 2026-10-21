import { prisma, type Db, type Prisma } from '../database/client.ts';
import { skipTake } from '../common/pagination.ts';
import type { AuditLogQuery } from './audit.schemas.ts';

export const auditRepository = {
  async create(data: Prisma.AuditLogUncheckedCreateInput, db: Db = prisma) {
    return db.auditLog.create({ data });
  },

  async list(hospitalId: string, query: AuditLogQuery) {
    const where: Prisma.AuditLogWhereInput = {
      hospitalId,
      userId: query.userId,
      action: query.action,
      entity: query.entity,
      entityId: query.entityId,
      patientId: query.patientId,
      occurredAt: query.from || query.to ? { gte: query.from, lt: query.to } : undefined,
      ...(query.search
        ? {
            OR: [
              { summary: { contains: query.search, mode: 'insensitive' } },
              { userName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.auditLog.findMany({ where, orderBy: { occurredAt: 'desc' }, ...skipTake(query) }),
      prisma.auditLog.count({ where }),
    ]);
    return { rows, total };
  },
};
