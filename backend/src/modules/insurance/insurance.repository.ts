import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListClaimsQuery, ListPayersQuery, ListPreauthsQuery } from './insurance.schemas.ts';

const liveDocs = { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } } as const;

const preauthInclude = {
  policy: true,
  enhancements: { orderBy: { createdAt: 'asc' } },
  documents: liveDocs,
} as const satisfies Prisma.InsurancePreauthInclude;

const claimInclude = {
  policy: true,
  preauth: { select: { id: true, preauthNumber: true, approvedMinor: true } },
  documents: liveDocs,
} as const satisfies Prisma.InsuranceClaimInclude;

export type PreauthWithDetail = Prisma.InsurancePreauthGetPayload<{ include: typeof preauthInclude }>;
export type ClaimWithDetail = Prisma.InsuranceClaimGetPayload<{ include: typeof claimInclude }>;

export const insuranceRepository = {
  // ---- Payers ----------------------------------------------------------------------------------

  async createPayer(data: Prisma.InsurancePayerUncheckedCreateInput, db: Db) {
    return db.insurancePayer.create({ data });
  },

  async findPayer(hospitalId: string, id: string, db: Db = prisma) {
    return db.insurancePayer.findFirst({ where: { hospitalId, id } });
  },

  async findPayerByCode(hospitalId: string, code: string, db: Db = prisma) {
    return db.insurancePayer.findFirst({ where: { hospitalId, code } });
  },

  async payersByIds(hospitalId: string, ids: string[]) {
    if (ids.length === 0) return [];
    return prisma.insurancePayer.findMany({ where: { hospitalId, id: { in: [...new Set(ids)] } } });
  },

  async updatePayer(id: string, data: Prisma.InsurancePayerUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.insurancePayer.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listPayers(hospitalId: string, query: ListPayersQuery) {
    const where: Prisma.InsurancePayerWhereInput = { hospitalId, kind: query.kind, isActive: query.active };
    if (query.search) {
      where.OR = [{ name: { contains: query.search, mode: 'insensitive' } }, { code: { contains: query.search, mode: 'insensitive' } }];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.insurancePayer.findMany({
        where,
        orderBy: orderByFor<string, Prisma.InsurancePayerOrderByWithRelationInput>(
          query.sort,
          { name: (d) => ({ name: d }), code: (d) => ({ code: d }), createdAt: (d) => ({ createdAt: d }) },
          [{ name: 'asc' }, { id: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.insurancePayer.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Policies --------------------------------------------------------------------------------

  async createPolicy(data: Prisma.InsurancePolicyUncheckedCreateInput, db: Db) {
    return db.insurancePolicy.create({ data });
  },

  async findPolicy(hospitalId: string, id: string, db: Db = prisma) {
    return db.insurancePolicy.findFirst({ where: { hospitalId, id } });
  },

  async findActivePolicyByHash(hospitalId: string, hash: string, db: Db) {
    return db.insurancePolicy.findFirst({ where: { hospitalId, policyNumberHash: hash, isActive: true } });
  },

  async updatePolicy(id: string, data: Prisma.InsurancePolicyUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.insurancePolicy.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async policiesOfPatient(hospitalId: string, patientId: string) {
    return prisma.insurancePolicy.findMany({ where: { hospitalId, patientId }, orderBy: [{ isActive: 'desc' }, { validTo: 'desc' }] });
  },

  // ---- Pre-authorisations ----------------------------------------------------------------------

  async createPreauth(data: Prisma.InsurancePreauthUncheckedCreateInput, db: Db) {
    return db.insurancePreauth.create({ data, include: preauthInclude });
  },

  async findPreauth(branchId: string, id: string, db: Db = prisma): Promise<PreauthWithDetail | null> {
    return db.insurancePreauth.findFirst({ where: { branchId, id }, include: preauthInclude });
  },

  async updatePreauth(id: string, data: Prisma.InsurancePreauthUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.insurancePreauth.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: preauthInclude });
  },

  async listPreauths(branchId: string, query: ListPreauthsQuery, patientIds: string[] | null) {
    const where: Prisma.InsurancePreauthWhereInput = { branchId, status: query.status, patientId: query.patientId };
    if (query.search) {
      where.OR = [
        { preauthNumber: { contains: query.search, mode: 'insensitive' } },
        { admissionNumber: { contains: query.search, mode: 'insensitive' } },
        ...(patientIds && patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.insurancePreauth.findMany({
        where,
        include: preauthInclude,
        orderBy: orderByFor<string, Prisma.InsurancePreauthOrderByWithRelationInput>(
          query.sort,
          { createdAt: (d) => ({ createdAt: d }), preauthNumber: (d) => ({ preauthNumber: d }), requestedMinor: (d) => ({ requestedMinor: d }) },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.insurancePreauth.count({ where }),
    ]);
    return { rows, total };
  },

  async createEnhancement(data: Prisma.InsuranceEnhancementUncheckedCreateInput, db: Db) {
    return db.insuranceEnhancement.create({ data });
  },

  async updateEnhancement(id: string, data: Prisma.InsuranceEnhancementUncheckedUpdateInput, db: Db) {
    return db.insuranceEnhancement.update({ where: { id }, data });
  },

  // ---- Claims ----------------------------------------------------------------------------------

  async createClaim(data: Prisma.InsuranceClaimUncheckedCreateInput, db: Db) {
    return db.insuranceClaim.create({ data, include: claimInclude });
  },

  async findClaim(branchId: string, id: string, db: Db = prisma): Promise<ClaimWithDetail | null> {
    return db.insuranceClaim.findFirst({ where: { branchId, id }, include: claimInclude });
  },

  // A claim on the bill that is not rejected: a bill is claimed once.
  async findLiveClaimForBill(billId: string, db: Db) {
    return db.insuranceClaim.findFirst({ where: { billId, status: { not: 'REJECTED' } } });
  },

  async updateClaim(id: string, data: Prisma.InsuranceClaimUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.insuranceClaim.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: claimInclude });
  },

  async listClaims(branchId: string, query: ListClaimsQuery, patientIds: string[] | null) {
    const where: Prisma.InsuranceClaimWhereInput = { branchId, patientId: query.patientId, status: query.open ? { in: ['SUBMITTED', 'QUERY'] } : query.status };
    if (query.search) {
      where.OR = [
        { claimNumber: { contains: query.search, mode: 'insensitive' } },
        { billNumber: { contains: query.search, mode: 'insensitive' } },
        ...(patientIds && patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.insuranceClaim.findMany({
        where,
        include: claimInclude,
        orderBy: orderByFor<string, Prisma.InsuranceClaimOrderByWithRelationInput>(
          query.sort,
          { submittedAt: (d) => ({ submittedAt: d }), claimNumber: (d) => ({ claimNumber: d }), claimedMinor: (d) => ({ claimedMinor: d }) },
          [{ submittedAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.insuranceClaim.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Documents -------------------------------------------------------------------------------

  async createDocument(data: Prisma.InsuranceDocumentUncheckedCreateInput, db: Db) {
    return db.insuranceDocument.create({ data });
  },

  async findDocument(branchId: string, id: string) {
    return prisma.insuranceDocument.findFirst({ where: { branchId, id, deletedAt: null } });
  },

  // ---- Patient merge ---------------------------------------------------------------------------

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.insurancePolicy.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.insurancePreauth.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.insuranceClaim.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.insuranceDocument.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
