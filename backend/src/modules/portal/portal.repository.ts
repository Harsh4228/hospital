import { prisma, type Db, type Prisma } from '../../database/client.ts';

export const portalRepository = {
  async listForPatient(branchId: string, patientId: string) {
    return prisma.portalLink.findMany({ where: { branchId, patientId }, orderBy: { createdAt: 'desc' }, take: 20 });
  },

  async find(branchId: string, id: string, db: Db = prisma) {
    return db.portalLink.findFirst({ where: { id, branchId } });
  },

  // For the patient's side, which has no branch yet: the link says which it belongs to.
  async findById(id: string) {
    return prisma.portalLink.findUnique({ where: { id } });
  },

  async findByTokenHash(tokenHash: string) {
    return prisma.portalLink.findUnique({ where: { tokenHash } });
  },

  async create(data: Prisma.PortalLinkUncheckedCreateInput, db: Db) {
    return db.portalLink.create({ data });
  },

  async update(id: string, data: Prisma.PortalLinkUncheckedUpdateInput, db: Db) {
    return db.portalLink.update({ where: { id }, data });
  },

  // Counts a wrong try in one statement (so parallel guesses all count) and locks the link at the limit.
  async recordFailure(id: string, maxAttempts: number) {
    const [row] = await prisma.$queryRaw<{ locked_at: Date | null }[]>`
      UPDATE portal_link
      SET failed_attempts = failed_attempts + 1,
          locked_at = CASE WHEN failed_attempts + 1 >= ${maxAttempts} THEN COALESCE(locked_at, now()) ELSE locked_at END,
          updated_at = now()
      WHERE id = ${id}::uuid
      RETURNING locked_at`;
    return { lockedAt: row?.locked_at ?? null };
  },

  async recordOpen(id: string) {
    await prisma.portalLink.update({ where: { id }, data: { lastOpenedAt: new Date(), openCount: { increment: 1 } } });
  },
};
