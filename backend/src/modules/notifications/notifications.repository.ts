import { prisma, type Db, type Prisma } from '../../database/client.ts';

export type NewNotification = Omit<Prisma.NotificationsNotificationUncheckedCreateInput, 'id' | 'createdAt' | 'updatedAt'>;

const select = {
  id: true,
  kind: true,
  title: true,
  body: true,
  link: true,
  patientId: true,
  readAt: true,
  acknowledgedAt: true,
  createdAt: true,
} as const;

// Every read and write here is scoped to one recipient: callers always pass the user id.
export const notificationsRepository = {
  async list(userId: string, opts: { unread?: boolean; critical?: boolean; skip: number; take: number }, db: Db = prisma) {
    const where: Prisma.NotificationsNotificationWhereInput = {
      userId,
      ...(opts.unread ? { readAt: null } : {}),
      // Critical alerts still waiting for an acknowledgement.
      ...(opts.critical ? { kind: 'LAB_CRITICAL', acknowledgedAt: null } : {}),
    };
    const [rows, total] = await Promise.all([
      db.notificationsNotification.findMany({
        where,
        select,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: opts.skip,
        take: opts.take,
      }),
      db.notificationsNotification.count({ where }),
    ]);
    return { rows, total };
  },

  countUnread(userId: string, db: Db = prisma) {
    return db.notificationsNotification.count({ where: { userId, readAt: null } });
  },

  countUnacknowledgedCritical(userId: string, db: Db = prisma) {
    return db.notificationsNotification.count({ where: { userId, kind: 'LAB_CRITICAL', acknowledgedAt: null } });
  },

  findOwn(userId: string, id: string, db: Db = prisma) {
    return db.notificationsNotification.findFirst({ where: { id, userId }, select });
  },

  async markRead(userId: string, id: string, db: Db = prisma) {
    await db.notificationsNotification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date(), updatedBy: userId },
    });
  },

  async markAllRead(userId: string, db: Db = prisma) {
    const { count } = await db.notificationsNotification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date(), updatedBy: userId },
    });
    return count;
  },

  async acknowledge(userId: string, id: string, db: Db = prisma) {
    const now = new Date();
    await db.notificationsNotification.updateMany({
      where: { id, userId, acknowledgedAt: null },
      data: { acknowledgedAt: now, updatedBy: userId },
    });
    await db.notificationsNotification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: now, updatedBy: userId },
    });
  },

  // Recipients among these users who already have an unread alert of this kind about this record.
  async usersWithUnread(userIds: string[], kind: string, entityId: string, db: Db = prisma) {
    if (userIds.length === 0) return new Set<string>();
    const rows = await db.notificationsNotification.findMany({
      where: { userId: { in: userIds }, kind, entityId, readAt: null },
      select: { userId: true },
    });
    return new Set(rows.map((r) => r.userId));
  },

  async createMany(data: NewNotification[], db: Db = prisma) {
    if (data.length === 0) return;
    await db.notificationsNotification.createMany({ data });
  },
};
