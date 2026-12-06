import { orderByFor, skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { SearchPatientsQuery } from './patients.schemas.ts';

const active = { deletedAt: null } as const;

// Everything shown on the patient profile, except vitals and documents (they have their own lists).
const profileInclude = {
  allergies: { where: active, orderBy: { createdAt: 'asc' } },
  historyItems: { where: active, orderBy: [{ year: 'asc' }, { createdAt: 'asc' }] },
  vitals: { where: active, orderBy: { recordedAt: 'desc' }, take: 1 },
} satisfies Prisma.PatientInclude;

// Search results: enough to pick the right patient, nothing sensitive.
const summarySelect = {
  id: true,
  mrn: true,
  fullName: true,
  gender: true,
  dateOfBirth: true,
  dobIsEstimated: true,
  phone: true,
  city: true,
  category: true,
  createdAt: true,
} satisfies Prisma.PatientSelect;

export type PatientProfileRow = Prisma.PatientGetPayload<{ include: typeof profileInclude }>;

export const patientsRepository = {
  // ---- Patients ----

  async search(hospitalId: string, query: SearchPatientsQuery) {
    const term = query.search;
    const digits = term?.replace(/\D/g, '') ?? '';
    const where: Prisma.PatientWhereInput = { hospitalId, ...active, ...(query.category ? { category: query.category } : {}) };
    if (term) {
      const or: Prisma.PatientWhereInput[] = [
        { mrn: { contains: term, mode: 'insensitive' } },
        { fullName: { contains: term, mode: 'insensitive' } },
      ];
      // Phone numbers: match on digits, whatever spacing or +91 was typed.
      if (digits.length >= 4) or.push({ phone: { contains: digits.length > 10 ? digits.slice(-10) : digits } }, { alternatePhone: { contains: digits } });
      where.OR = or;
    }
    const [rows, total] = await prisma.$transaction([
      prisma.patient.findMany({
        where,
        select: summarySelect,
        orderBy: orderByFor<string, Prisma.PatientOrderByWithRelationInput>(
          query.sort,
          { fullName: (d) => ({ fullName: d }), mrn: (d) => ({ mrn: d }), createdAt: (d) => ({ createdAt: d }) },
          // Searching: by name. Browsing: newest registrations first.
          [term ? { fullName: 'asc' } : { createdAt: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.patient.count({ where }),
    ]);
    return { rows, total };
  },

  // Possible duplicates of a new registration: same ID proof, same phone, or same name and birth year.
  async findPossibleDuplicates(
    hospitalId: string,
    probe: { idProofHash: string | null; abhaNumber?: string | null; phone: string; fullName: string; birthYear: number },
  ) {
    const yearStart = new Date(Date.UTC(probe.birthYear - 1, 0, 1));
    const yearEnd = new Date(Date.UTC(probe.birthYear + 2, 0, 1));
    return prisma.patient.findMany({
      where: {
        hospitalId,
        ...active,
        OR: [
          ...(probe.idProofHash ? [{ idProofHash: probe.idProofHash }] : []),
          ...(probe.abhaNumber ? [{ abhaNumber: probe.abhaNumber }] : []),
          // Last 10 digits: the same number with or without the trunk 0.
          { phone: { endsWith: probe.phone.slice(-10) } },
          { fullName: { equals: probe.fullName, mode: 'insensitive' }, dateOfBirth: { gte: yearStart, lt: yearEnd } },
        ],
      },
      select: { ...summarySelect, idProofHash: true, abhaNumber: true },
      take: 10,
    });
  },

  // A record merged into another one: kept, but out of search. Used to send staff to the kept record.
  async findMerged(hospitalId: string, id: string) {
    return prisma.patient.findFirst({ where: { id, hospitalId, mergedIntoId: { not: null } }, select: { mergedIntoId: true } });
  },

  // Groups of active patients that look like the same person, for the duplicates list. Each row is
  // one pair, with why they match; the pair is listed once (a.id < b.id).
  async findDuplicatePairs(hospitalId: string, query: { page: number; pageSize: number }) {
    const offset = (query.page - 1) * query.pageSize;
    const pairs = await prisma.$queryRaw<{ a_id: string; b_id: string; same_phone: boolean; same_proof: boolean; same_abha: boolean; same_name: boolean }[]>`
      SELECT a.id AS a_id, b.id AS b_id,
        (right(a.phone, 10) = right(b.phone, 10) AND length(a.phone) >= 10) AS same_phone,
        (a.id_proof_hash IS NOT NULL AND a.id_proof_hash = b.id_proof_hash) AS same_proof,
        (a.abha_number IS NOT NULL AND a.abha_number = b.abha_number) AS same_abha,
        (lower(a.full_name) = lower(b.full_name) AND abs(extract(year from a.date_of_birth) - extract(year from b.date_of_birth)) <= 1) AS same_name
      FROM patients.patients_patient a
      JOIN patients.patients_patient b ON a.hospital_id = b.hospital_id AND a.id < b.id
      WHERE a.hospital_id = ${hospitalId}::uuid AND a.deleted_at IS NULL AND b.deleted_at IS NULL
        AND (
          (right(a.phone, 10) = right(b.phone, 10) AND length(a.phone) >= 10 AND lower(a.first_name) = lower(b.first_name))
          OR (a.id_proof_hash IS NOT NULL AND a.id_proof_hash = b.id_proof_hash)
          OR (a.abha_number IS NOT NULL AND a.abha_number = b.abha_number)
          OR (lower(a.full_name) = lower(b.full_name) AND abs(extract(year from a.date_of_birth) - extract(year from b.date_of_birth)) <= 1)
        )
      ORDER BY a.created_at DESC
      LIMIT ${query.pageSize} OFFSET ${offset}`;
    return pairs;
  },

  async findSummaries(hospitalId: string, ids: string[]) {
    return prisma.patient.findMany({ where: { hospitalId, id: { in: ids } }, select: summarySelect });
  },

  // Moves everything recorded against one patient to another, for a merge.
  async repointRecords(fromId: string, toId: string, db: Db) {
    await db.patientHistoryItem.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.patientVitals.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.patientDocument.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.patientConsent.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },

  async allergiesOf(patientId: string, db: Db) {
    return db.patientAllergy.findMany({ where: { patientId, ...active } });
  },

  async moveAllergy(id: string, toPatientId: string, db: Db) {
    await db.patientAllergy.update({ where: { id }, data: { patientId: toPatientId } });
  },

  async findProfile(hospitalId: string, id: string, db: Db = prisma) {
    return db.patient.findFirst({ where: { id, hospitalId, ...active }, include: profileInclude });
  },

  async findPatient(hospitalId: string, id: string, db: Db = prisma) {
    return db.patient.findFirst({ where: { id, hospitalId, ...active } });
  },

  // Name and MRN for other modules' screens. Includes merged/removed patients, so old bills
  // still show who they were for.
  async findBriefs(hospitalId: string, ids: string[]) {
    return prisma.patient.findMany({ where: { hospitalId, id: { in: ids } }, select: { id: true, mrn: true, fullName: true, firstName: true, lastName: true, gender: true } });
  },

  async create(data: Prisma.PatientUncheckedCreateInput, db: Db = prisma) {
    return db.patient.create({ data });
  },

  async update(id: string, data: Prisma.PatientUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.patient.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Allergies and history ----

  async createAllergies(data: Prisma.PatientAllergyUncheckedCreateInput[], db: Db) {
    await db.patientAllergy.createMany({ data });
  },

  async updateAllergy(id: string, data: Prisma.PatientAllergyUncheckedUpdateInput, db: Db) {
    await db.patientAllergy.update({ where: { id }, data });
  },

  async createHistoryItems(data: Prisma.PatientHistoryItemUncheckedCreateInput[], db: Db) {
    await db.patientHistoryItem.createMany({ data });
  },

  async updateHistoryItem(id: string, data: Prisma.PatientHistoryItemUncheckedUpdateInput, db: Db) {
    await db.patientHistoryItem.update({ where: { id }, data });
  },

  // ---- Vitals ----

  async listVitals(patientId: string, query: { page: number; pageSize: number }) {
    const where = { patientId, ...active };
    const [rows, total] = await prisma.$transaction([
      prisma.patientVitals.findMany({ where, orderBy: { recordedAt: 'desc' }, ...skipTake(query) }),
      prisma.patientVitals.count({ where }),
    ]);
    return { rows, total };
  },

  async findVitals(patientId: string, id: string, db: Db = prisma) {
    return db.patientVitals.findFirst({ where: { id, patientId, ...active } });
  },

  async createVitals(data: Prisma.PatientVitalsUncheckedCreateInput, db: Db = prisma) {
    return db.patientVitals.create({ data });
  },

  async updateVitals(id: string, data: Prisma.PatientVitalsUncheckedUpdateInput, db: Db) {
    return db.patientVitals.update({ where: { id }, data });
  },

  // ---- Documents ----

  async listDocuments(patientId: string) {
    return prisma.patientDocument.findMany({ where: { patientId, ...active }, orderBy: { createdAt: 'desc' } });
  },

  async findDocument(patientId: string, id: string, db: Db = prisma) {
    return db.patientDocument.findFirst({ where: { id, patientId, ...active } });
  },

  // ---- Consents ----

  async listConsents(patientId: string) {
    return prisma.patientConsent.findMany({ where: { patientId }, orderBy: { givenAt: 'desc' } });
  },

  async findConsent(patientId: string, id: string, db: Db = prisma) {
    return db.patientConsent.findFirst({ where: { id, patientId } });
  },

  async createConsent(data: Prisma.PatientConsentUncheckedCreateInput, db: Db) {
    return db.patientConsent.create({ data });
  },

  async updateConsent(id: string, data: Prisma.PatientConsentUncheckedUpdateInput, db: Db, expectedVersion?: number) {
    return db.patientConsent.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async documentTitles(patientId: string, ids: string[]) {
    if (ids.length === 0) return new Map<string, string>();
    const rows = await prisma.patientDocument.findMany({ where: { patientId, id: { in: ids } }, select: { id: true, title: true } });
    return new Map(rows.map((r) => [r.id, r.title]));
  },

  async createDocument(data: Prisma.PatientDocumentUncheckedCreateInput, db: Db = prisma) {
    return db.patientDocument.create({ data });
  },

  async updateDocument(id: string, data: Prisma.PatientDocumentUncheckedUpdateInput, db: Db) {
    return db.patientDocument.update({ where: { id }, data });
  },

  // ---- Timeline ----

  async timelineSources(patientId: string, limit: number) {
    const [vitals, documents] = await prisma.$transaction([
      prisma.patientVitals.findMany({ where: { patientId, ...active }, orderBy: { recordedAt: 'desc' }, take: limit }),
      prisma.patientDocument.findMany({ where: { patientId, ...active }, orderBy: { createdAt: 'desc' }, take: limit }),
    ]);
    return { vitals, documents };
  },
};
