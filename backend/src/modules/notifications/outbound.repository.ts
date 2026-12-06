import { skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';

export const outboundRepository = {
  async create(data: Prisma.NotificationsOutboundMessageUncheckedCreateInput, db: Db = prisma) {
    return db.notificationsOutboundMessage.create({ data });
  },

  async update(id: string, data: Prisma.NotificationsOutboundMessageUncheckedUpdateInput, db: Db = prisma) {
    return db.notificationsOutboundMessage.update({ where: { id }, data });
  },

  async find(branchId: string, id: string) {
    return prisma.notificationsOutboundMessage.findFirst({ where: { id, branchId } });
  },

  async list(branchId: string, query: { page: number; pageSize: number; status?: Prisma.NotificationsOutboundMessageWhereInput['status']; patientId?: string }) {
    const where: Prisma.NotificationsOutboundMessageWhereInput = { branchId, status: query.status, patientId: query.patientId };
    const [rows, total] = await prisma.$transaction([
      prisma.notificationsOutboundMessage.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(query) }),
      prisma.notificationsOutboundMessage.count({ where }),
    ]);
    return { rows, total };
  },

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.notificationsOutboundMessage.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
