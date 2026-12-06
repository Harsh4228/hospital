import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { encryptField } from '../../common/field-encryption.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { emergencyService } from '../emergency/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { mortuaryRepository as repo, type CaseRow } from './mortuary.repository.ts';
import type { AdmitInput, CertificateInput, CreateChamberInput, ListCasesQuery, ReceiverIdType, ReleaseInput, UpdateCaseInput, UpdateChamberInput } from './mortuary.schemas.ts';

const DAY = 86_400_000;
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

type PatientRef = { id: string; mrn: string; fullName: string };

// Whole days a body has been (or was) in storage.
export function daysInStorage(admittedAt: Date, until: Date) {
  return Math.max(0, Math.floor((until.getTime() - admittedAt.getTime()) / DAY));
}

// Aadhaar numbers are never stored, not even encrypted (decision 0008): only the last 4.
export function receiverIdColumns(type: ReceiverIdType, number: string) {
  return { receiverIdType: type, receiverIdEncrypted: type === 'AADHAAR' ? null : encryptField(number), receiverIdLast4: number.slice(-4) };
}

function nameOf(c: { patientId: string | null; unknownDescription: string | null }, patient: PatientRef | undefined) {
  if (c.patientId) return patient?.fullName ?? 'Patient';
  return c.unknownDescription ?? 'Unknown person';
}

function toCase(c: CaseRow, patient: PatientRef | undefined, names: Map<string, string>, now: Date) {
  return {
    id: c.id,
    caseNumber: c.caseNumber,
    patient: c.patientId ? (patient ?? { id: c.patientId, mrn: '', fullName: 'Patient' }) : null,
    unknownDescription: c.unknownDescription,
    displayName: nameOf(c, patient),
    timeOfDeath: c.timeOfDeath.toISOString(),
    causeOfDeath: c.causeOfDeath,
    source: c.source,
    isMlc: c.isMlc,
    policeStation: c.policeStation,
    firNumber: c.firNumber,
    emergencyCaseId: c.emergencyCaseId,
    chamber: c.chamber ? { id: c.chamber.id, code: c.chamber.code } : null,
    admittedAt: c.admittedAt.toISOString(),
    daysInStorage: daysInStorage(c.admittedAt, c.releasedAt ?? now),
    status: c.status,
    postMortemRequested: c.postMortemRequested,
    postMortemDone: c.postMortemDone,
    // The receiver's ID number never leaves the server: last 4 only.
    release: c.releasedAt
      ? {
          releasedAt: c.releasedAt.toISOString(),
          receiverName: c.receiverName ?? '',
          receiverRelation: c.receiverRelation ?? '',
          receiverIdType: c.receiverIdType as ReceiverIdType,
          receiverIdLast4: c.receiverIdLast4 ?? '',
          receiverPhone: c.receiverPhone ?? '',
          witnessName: c.witnessName ?? '',
          policeNocReference: c.policeNocReference,
          note: c.releaseNote,
          releasedByName: c.releasedBy ? (names.get(c.releasedBy) ?? null) : null,
        }
      : null,
    certificate:
      c.certImmediateCause && c.certifiedAt
        ? {
            immediateCause: c.certImmediateCause,
            immediateInterval: c.certImmediateInterval,
            antecedentCause: c.certAntecedentCause,
            antecedentInterval: c.certAntecedentInterval,
            underlyingCause: c.certUnderlyingCause,
            underlyingInterval: c.certUnderlyingInterval,
            otherConditions: c.certOtherConditions,
            mannerOfDeath: c.certMannerOfDeath as 'NATURAL' | 'ACCIDENT' | 'SUICIDE' | 'HOMICIDE' | 'PENDING_INVESTIGATION',
            certifyingDoctorName: c.certDoctorName ?? '',
            certifyingDoctorRegNo: c.certDoctorRegNo,
            certifiedAt: c.certifiedAt.toISOString(),
          }
        : null,
    version: c.version,
  };
}

async function present(ctx: AuthedContext, c: CaseRow) {
  const [patients, names] = await Promise.all([patientsService.briefs(ctx, c.patientId ? [c.patientId] : []), usersService.names(ctx, [c.releasedBy])]);
  return toCase(c, c.patientId ? patients.get(c.patientId) : undefined, names, new Date());
}

async function caseOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const c = await repo.findCase(ctx.user.branchId, id, db);
  if (!c) throw notFound('Mortuary case');
  return c;
}

function assertOpen(c: CaseRow) {
  if (c.status === 'RELEASED') throw businessRule('CASE_RELEASED', `Body ${c.caseNumber} has been released; its record is closed.`);
}

// Takes a free chamber for a body, under the chamber lock.
async function occupy(ctx: AuthedContext, chamberId: string, db: Db) {
  await repo.lockChamber(chamberId, db);
  const chamber = await repo.findChamber(ctx.user.branchId, chamberId, db);
  if (!chamber) throw notFound('Chamber');
  if (chamber.status !== 'FREE') throw businessRule('CHAMBER_NOT_FREE', `Chamber ${chamber.code} is ${chamber.status === 'OCCUPIED' ? 'occupied' : 'under maintenance'}.`);
  await repo.updateChamber(chamber.id, { status: 'OCCUPIED', updatedBy: ctx.user.id }, chamber.version, db);
  return chamber;
}

async function free(ctx: AuthedContext, chamberId: string, db: Db) {
  await repo.lockChamber(chamberId, db);
  const chamber = await repo.findChamber(ctx.user.branchId, chamberId, db);
  if (chamber && chamber.status === 'OCCUPIED') await repo.updateChamber(chamber.id, { status: 'FREE', updatedBy: ctx.user.id }, chamber.version, db);
}

const audit = (ctx: AuthedContext, c: { id: string; patientId: string | null }, action: 'create' | 'update' | 'read', summary: string, db?: Db, changes?: Record<string, { from: unknown; to: unknown }> | null) =>
  auditService.record(ctx, { action, entity: 'mortuary_case', entityId: c.id, patientId: c.patientId, summary, changes }, db);

export const mortuaryService = {
  // ---- Chambers ----------------------------------------------------------------------------------

  // The board: every chamber with its occupant and days in storage.
  async board(ctx: AuthedContext) {
    const chambers = await repo.listChambers(ctx.user.branchId);
    const occupants = chambers.flatMap((ch) => ch.cases);
    const patients = await patientsService.briefs(ctx, occupants.flatMap((c) => (c.patientId ? [c.patientId] : [])));
    const now = new Date();
    for (const c of occupants) await audit(ctx, c, 'read', `Viewed body ${c.caseNumber} on the mortuary board`);
    return chambers.map((ch) => {
      const c = ch.cases[0];
      return {
        id: ch.id,
        code: ch.code,
        status: ch.status,
        note: ch.note,
        occupant: c
          ? {
              caseId: c.id,
              caseNumber: c.caseNumber,
              displayName: nameOf(c, c.patientId ? patients.get(c.patientId) : undefined),
              admittedAt: c.admittedAt.toISOString(),
              daysInStorage: daysInStorage(c.admittedAt, now),
              isMlc: c.isMlc,
              postMortemRequested: c.postMortemRequested,
              postMortemDone: c.postMortemDone,
            }
          : null,
        version: ch.version,
      };
    });
  },

  async createChamber(ctx: AuthedContext, input: CreateChamberInput) {
    const ch = await prisma.$transaction(async (tx) => {
      if (await repo.findChamberByCode(ctx.user.branchId, input.code, tx)) throw businessRule('DUPLICATE_CHAMBER', `Chamber ${input.code} already exists.`);
      const created = await repo.createChamber({ ...scope(ctx), ...stamp(ctx), code: input.code, note: input.note }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'mortuary_chamber', entityId: created.id, summary: `Added cold chamber ${created.code}` }, tx);
      return created;
    });
    return { id: ch.id, code: ch.code, status: ch.status, note: ch.note, occupant: null, version: ch.version };
  },

  async updateChamber(ctx: AuthedContext, id: string, input: UpdateChamberInput) {
    await prisma.$transaction(async (tx) => {
      await repo.lockChamber(id, tx);
      const ch = await repo.findChamber(ctx.user.branchId, id, tx);
      if (!ch) throw notFound('Chamber');
      assertVersion('chamber', ch, input.version);
      if (input.code !== ch.code && (await repo.findChamberByCode(ctx.user.branchId, input.code, tx))) throw businessRule('DUPLICATE_CHAMBER', `Chamber ${input.code} already exists.`);
      if (input.maintenance && ch.status === 'OCCUPIED') throw businessRule('CHAMBER_OCCUPIED', `Chamber ${ch.code} holds a body. Release or move it first.`);
      const status = ch.status === 'OCCUPIED' ? 'OCCUPIED' : input.maintenance ? 'MAINTENANCE' : 'FREE';
      const after = await repo.updateChamber(id, { code: input.code, note: input.note, status, updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'mortuary_chamber', entityId: id, summary: `Updated cold chamber ${after.code}`, changes: diffChanges(ch, after, ['code', 'note', 'status']) },
        tx,
      );
    });
    return (await this.board(ctx)).find((c) => c.id === id)!;
  },

  // ---- Cases -------------------------------------------------------------------------------------

  async listCases(ctx: AuthedContext, query: ListCasesQuery) {
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { rows, total } = await repo.listCases(ctx.user.branchId, query, matches ? matches.data.map((p) => p.id) : null);
    const [patients, names] = await Promise.all([
      patientsService.briefs(ctx, rows.flatMap((c) => (c.patientId ? [c.patientId] : []))),
      usersService.names(ctx, rows.map((c) => c.releasedBy)),
    ]);
    const now = new Date();
    for (const c of rows) await audit(ctx, c, 'read', `Viewed body ${c.caseNumber} in the mortuary register`);
    return toPage(rows.map((c) => toCase(c, c.patientId ? patients.get(c.patientId) : undefined, names, now)), total, query);
  },

  async getCase(ctx: AuthedContext, id: string) {
    const c = await caseOrThrow(ctx, id);
    await audit(ctx, c, 'read', `Viewed mortuary record ${c.caseNumber}`);
    return present(ctx, c);
  },

  async admit(ctx: AuthedContext, input: AdmitInput) {
    if (input.timeOfDeath.getTime() > Date.now() + 60_000) throw businessRule('INVALID_TIME', 'The time of death cannot be in the future.');
    const patient = input.patientId ? await patientsService.brief(ctx, input.patientId) : null;
    if (input.emergencyCaseId) {
      const { data: er } = await emergencyService.getCase(ctx, input.emergencyCaseId);
      if (!er.isMlc) throw businessRule('NOT_MLC_CASE', `Emergency case ${er.caseNumber} is not a medico-legal case.`);
      if (!input.patientId || er.patientId !== input.patientId) throw businessRule('CASE_PATIENT_MISMATCH', `Emergency case ${er.caseNumber} is for a different patient.`);
    }
    const row = await prisma.$transaction(async (tx) => {
      if (patient) {
        const existing = await repo.findInStorageForPatient(ctx.user.branchId, patient.id, tx);
        if (existing) throw businessRule('ALREADY_IN_MORTUARY', `${patient.fullName} is already in the mortuary as ${existing.caseNumber}.`);
      }
      if (input.chamberId) await occupy(ctx, input.chamberId, tx);
      const caseNumber = await settingsService.nextId(ctx, 'mortuary_case', tx);
      const created = await repo.createCase(
        {
          ...scope(ctx),
          ...stamp(ctx),
          caseNumber,
          patientId: patient?.id ?? null,
          unknownDescription: patient ? null : input.unknownDescription,
          timeOfDeath: input.timeOfDeath,
          causeOfDeath: input.causeOfDeath,
          source: input.source,
          isMlc: input.isMlc || !!input.emergencyCaseId,
          policeStation: input.policeStation,
          firNumber: input.firNumber,
          emergencyCaseId: input.emergencyCaseId,
          chamberId: input.chamberId,
          postMortemRequested: input.postMortemRequested,
        },
        tx,
      );
      if (patient) await patientsService.markDeceased(ctx, patient.id, input.timeOfDeath, tx);
      await audit(ctx, created, 'create', `Admitted body ${caseNumber} (${patient ? `${patient.fullName}, ${patient.mrn}` : 'unknown person'}) to the mortuary`, tx);
      return created;
    });
    return present(ctx, row);
  },

  async updateCase(ctx: AuthedContext, id: string, input: UpdateCaseInput) {
    if (input.postMortemDone && !input.postMortemRequested) throw businessRule('POST_MORTEM_NOT_REQUESTED', 'Mark the post-mortem as requested before marking it done.');
    const row = await prisma.$transaction(async (tx) => {
      const c = await caseOrThrow(ctx, id, tx);
      assertVersion('mortuary record', c, input.version);
      assertOpen(c);
      const { version: expected, ...changes } = input;
      const after = await repo.updateCase(id, { ...changes, updatedBy: ctx.user.id }, expected, tx);
      await audit(ctx, c, 'update', `Updated mortuary record ${c.caseNumber}`, tx, diffChanges(c, after, ['causeOfDeath', 'isMlc', 'policeStation', 'firNumber', 'postMortemRequested', 'postMortemDone']));
      return after;
    });
    return present(ctx, row);
  },

  // Into a chamber, or from one to another; the old one is freed in the same transaction.
  async moveChamber(ctx: AuthedContext, id: string, input: { version: number; chamberId: string }) {
    const row = await prisma.$transaction(async (tx) => {
      const c = await caseOrThrow(ctx, id, tx);
      assertVersion('mortuary record', c, input.version);
      assertOpen(c);
      if (c.chamberId === input.chamberId) return c;
      const chamber = await occupy(ctx, input.chamberId, tx);
      if (c.chamberId) await free(ctx, c.chamberId, tx);
      const after = await repo.updateCase(id, { chamberId: chamber.id, updatedBy: ctx.user.id }, input.version, tx);
      await audit(ctx, c, 'update', `Moved body ${c.caseNumber} ${c.chamber ? `from chamber ${c.chamber.code} ` : ''}to chamber ${chamber.code}`, tx);
      return after;
    });
    return present(ctx, row);
  },

  // The medical certificate of cause of death details (Form 4 / 4A). Corrections are audited.
  async saveCertificate(ctx: AuthedContext, id: string, input: CertificateInput) {
    const row = await prisma.$transaction(async (tx) => {
      const c = await caseOrThrow(ctx, id, tx);
      assertVersion('mortuary record', c, input.version);
      const after = await repo.updateCase(
        id,
        {
          certImmediateCause: input.immediateCause,
          certImmediateInterval: input.immediateInterval,
          certAntecedentCause: input.antecedentCause,
          certAntecedentInterval: input.antecedentInterval,
          certUnderlyingCause: input.underlyingCause,
          certUnderlyingInterval: input.underlyingInterval,
          certOtherConditions: input.otherConditions,
          certMannerOfDeath: input.mannerOfDeath,
          certDoctorName: input.certifyingDoctorName,
          certDoctorRegNo: input.certifyingDoctorRegNo,
          certifiedAt: c.certifiedAt ?? new Date(),
          certifiedBy: ctx.user.id,
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      const fields = ['certImmediateCause', 'certAntecedentCause', 'certUnderlyingCause', 'certOtherConditions', 'certMannerOfDeath', 'certDoctorName', 'certDoctorRegNo'] as const;
      await audit(ctx, c, 'update', `${c.certifiedAt ? 'Corrected' : 'Recorded'} the cause of death certificate details of ${c.caseNumber}`, tx, diffChanges(c, after, [...fields]));
      return after;
    });
    return present(ctx, row);
  },

  // Hand the body over. MLC bodies need the police NOC; the chamber is freed in the same transaction.
  async release(ctx: AuthedContext, id: string, input: ReleaseInput) {
    const row = await prisma.$transaction(async (tx) => {
      const c = await caseOrThrow(ctx, id, tx);
      assertVersion('mortuary record', c, input.version);
      assertOpen(c);
      if (c.isMlc && !input.policeNocReference) throw businessRule('POLICE_NOC_REQUIRED', `Body ${c.caseNumber} is a medico-legal case. Enter the police NOC reference before release.`);
      if (c.postMortemRequested && !c.postMortemDone) throw businessRule('POST_MORTEM_PENDING', `The post-mortem of ${c.caseNumber} is not done yet.`);
      if (input.releasedAt < c.admittedAt || input.releasedAt.getTime() > Date.now() + 60_000) {
        throw businessRule('INVALID_TIME', 'The release time must be after admission and not in the future.');
      }
      if (c.chamberId) await free(ctx, c.chamberId, tx);
      const after = await repo.updateCase(
        id,
        {
          status: 'RELEASED',
          releasedAt: input.releasedAt,
          releasedBy: ctx.user.id,
          receiverName: input.receiverName,
          receiverRelation: input.receiverRelation,
          ...receiverIdColumns(input.receiverIdType, input.receiverIdNumber),
          receiverPhone: input.receiverPhone,
          witnessName: input.witnessName,
          policeNocReference: input.policeNocReference,
          releaseNote: input.note,
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      // Never audit the ID number; only the type and last 4.
      await audit(ctx, c, 'update', `Released body ${c.caseNumber} to ${input.receiverName} (${input.receiverRelation}, ${input.receiverIdType} ending ${after.receiverIdLast4})`, tx);
      return after;
    });
    return present(ctx, row);
  },
};
