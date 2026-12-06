import { prisma, type Db, type Prisma } from '../../database/client.ts';
import { skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';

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
      UPDATE portal.portal_link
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

// ---- Portal extras: family links and feedback ----

export const portalExtrasRepository = {
  async familyFor(accountPatientId: string, db: Db = prisma) {
    return db.portalFamilyLink.findMany({ where: { accountPatientId }, orderBy: { requestedAt: 'desc' }, take: 20 });
  },

  async findFamily(accountPatientId: string, memberPatientId: string, db: Db = prisma) {
    return db.portalFamilyLink.findUnique({ where: { accountPatientId_memberPatientId: { accountPatientId, memberPatientId } } });
  },

  async findFamilyById(branchId: string, id: string, db: Db = prisma) {
    return db.portalFamilyLink.findFirst({ where: { id, branchId } });
  },

  async createFamily(data: Prisma.PortalFamilyLinkUncheckedCreateInput, db: Db) {
    return db.portalFamilyLink.create({ data });
  },

  async updateFamily(id: string, data: Prisma.PortalFamilyLinkUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.portalFamilyLink.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listFamily(branchId: string, query: { status?: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'REVOKED'; page: number; pageSize: number }) {
    const where: Prisma.PortalFamilyLinkWhereInput = { branchId, status: query.status };
    const [rows, total] = await prisma.$transaction([
      prisma.portalFamilyLink.findMany({ where, orderBy: [{ requestedAt: 'desc' }, { id: 'asc' }], ...skipTake(query) }),
      prisma.portalFamilyLink.count({ where }),
    ]);
    return { rows, total };
  },

  async createFeedback(data: Prisma.PortalFeedbackUncheckedCreateInput, db: Db = prisma) {
    return db.portalFeedback.create({ data });
  },

  async listFeedback(
    branchId: string,
    query: { kind?: 'FEEDBACK' | 'COMPLAINT'; category?: string; patientId?: string; maxRating?: number; from?: Date; to?: Date; page: number; pageSize: number },
  ) {
    const where: Prisma.PortalFeedbackWhereInput = {
      branchId,
      deletedAt: null,
      kind: query.kind,
      category: query.category as Prisma.PortalFeedbackWhereInput['category'],
      patientId: query.patientId,
      ...(query.maxRating ? { rating: { lte: query.maxRating } } : {}),
      ...(query.from || query.to ? { createdAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lt: query.to } : {}) } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.portalFeedback.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...skipTake(query) }),
      prisma.portalFeedback.count({ where }),
    ]);
    return { rows, total };
  },
};
