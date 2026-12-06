import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { EmergencyPoliceIntimation } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { emergencyRepository } from './emergency.repository.ts';
import { mlcRepository as repo, type MlcRow } from './mlc.repository.ts';
import type { IntimationInput, MarkMlcInput, MlcRegisterQuery, UpdateMlcInput } from './mlc.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });

export const MLC_TYPE_LABELS = {
  ROAD_ACCIDENT: 'Road accident',
  ASSAULT: 'Assault',
  BURNS: 'Burns',
  POISONING: 'Poisoning',
  FALL: 'Fall from height',
  OTHER: 'Other',
} as const;

type PatientRef = { id: string; mrn: string; fullName: string };

function toIntimation(i: EmergencyPoliceIntimation) {
  return {
    id: i.id,
    policeStation: i.policeStation,
    officerName: i.officerName,
    officerBadge: i.officerBadge,
    intimatedAt: i.intimatedAt.toISOString(),
    mode: i.mode,
    referenceNumber: i.referenceNumber,
    version: i.version,
  };
}

function toMlc(m: MlcRow, patient: PatientRef | undefined, names: Map<string, string>, caseNumber: string | null) {
  return {
    id: m.id,
    mlcNumber: m.mlcNumber,
    caseId: m.caseId,
    caseNumber,
    patient: patient ?? { id: m.patientId, mrn: '', fullName: 'Unknown patient' },
    type: m.type,
    reason: m.reason,
    injuryDescription: m.injuryDescription,
    broughtByName: m.broughtByName,
    broughtByRelation: m.broughtByRelation,
    broughtByPhone: m.broughtByPhone,
    markedAt: m.markedAt.toISOString(),
    markedByName: names.get(m.markedBy) ?? null,
    enteredInError: m.enteredInError,
    errorReason: m.errorReason,
    // Police must be told of every MLC; the register shows the ones still waiting.
    policeIntimated: m.intimations.length > 0,
    intimations: m.intimations.map(toIntimation),
    version: m.version,
  };
}

async function caseOrThrow(ctx: AuthedContext, caseId: string, db: Db = prisma) {
  const c = await emergencyRepository.findCaseById(ctx.user.branchId, caseId, db);
  if (!c) throw notFound('Emergency case');
  return c;
}

async function mlcOrThrow(ctx: AuthedContext, caseId: string, db: Db = prisma) {
  const m = await repo.findByCase(ctx.user.branchId, caseId, db);
  if (!m) throw notFound('Medico-legal case');
  return m;
}

async function present(ctx: AuthedContext, m: MlcRow, caseNumber: string | null) {
  const [patients, names] = await Promise.all([patientsService.briefs(ctx, [m.patientId]), usersService.names(ctx, [m.markedBy])]);
  return toMlc(m, patients.get(m.patientId), names, caseNumber);
}

export const mlcService = {
  async get(ctx: AuthedContext, caseId: string) {
    const c = await caseOrThrow(ctx, caseId);
    const m = await repo.findByCase(ctx.user.branchId, caseId);
    await auditService.record(ctx, { action: 'read', entity: 'emergency_mlc', entityId: caseId, patientId: c.patientId, summary: `Viewed medico-legal details of case ${c.caseNumber}` });
    return m ? present(ctx, m, c.caseNumber) : null;
  },

  // Once a case is marked MLC it stays one; a mistake is "marked in error", never removed.
  async mark(ctx: AuthedContext, caseId: string, input: MarkMlcInput) {
    const row = await prisma.$transaction(async (tx) => {
      const c = await caseOrThrow(ctx, caseId, tx);
      const existing = await repo.findByCase(ctx.user.branchId, caseId, tx);
      if (existing) throw businessRule('ALREADY_MLC', `Case ${c.caseNumber} is already medico-legal case ${existing.mlcNumber}.`);
      const mlcNumber = await settingsService.nextId(ctx, 'mlc', tx);
      const created = await repo.create(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          ...stamp(ctx),
          mlcNumber,
          caseId,
          patientId: c.patientId,
          markedBy: ctx.user.id,
          ...input,
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'emergency_mlc', entityId: created.id, patientId: c.patientId, summary: `Marked case ${c.caseNumber} as medico-legal case ${mlcNumber} (${MLC_TYPE_LABELS[input.type]})` },
        tx,
      );
      return { created, caseNumber: c.caseNumber };
    });
    return present(ctx, row.created, row.caseNumber);
  },

  async update(ctx: AuthedContext, caseId: string, input: UpdateMlcInput) {
    const { version, ...changes } = input;
    const row = await prisma.$transaction(async (tx) => {
      const before = await mlcOrThrow(ctx, caseId, tx);
      assertVersion('medico-legal case', before, version);
      if (before.enteredInError) throw businessRule('MLC_IN_ERROR', 'This medico-legal record was marked in error and cannot be changed.');
      const after = await repo.update(before.id, { ...changes, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'emergency_mlc', entityId: before.id, patientId: before.patientId, summary: `Updated medico-legal case ${before.mlcNumber}` }, tx);
      return after;
    });
    return present(ctx, row, null);
  },

  async markError(ctx: AuthedContext, caseId: string, input: { version: number; reason: string }) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await mlcOrThrow(ctx, caseId, tx);
      assertVersion('medico-legal case', before, input.version);
      if (before.enteredInError) throw businessRule('MLC_IN_ERROR', 'Already marked in error.');
      const after = await repo.update(before.id, { enteredInError: true, errorReason: input.reason, errorAt: new Date(), errorBy: ctx.user.id, updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'emergency_mlc', entityId: before.id, patientId: before.patientId, summary: `Marked medico-legal case ${before.mlcNumber} in error: ${input.reason}`, changes: { enteredInError: { from: false, to: true } } },
        tx,
      );
      return after;
    });
    return present(ctx, row, null);
  },

  async addIntimation(ctx: AuthedContext, caseId: string, input: IntimationInput) {
    if (input.intimatedAt.getTime() > Date.now() + 5 * 60_000) throw businessRule('FUTURE_TIME', 'The intimation time cannot be in the future.');
    const row = await prisma.$transaction(async (tx) => {
      const m = await mlcOrThrow(ctx, caseId, tx);
      if (m.enteredInError) throw businessRule('MLC_IN_ERROR', 'This medico-legal record was marked in error.');
      const created = await repo.addIntimation({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId, ...stamp(ctx), mlcId: m.id, ...input }, tx);
      await auditService.record(
        ctx,
        { action: 'create', entity: 'emergency_police_intimation', entityId: created.id, patientId: m.patientId, summary: `Recorded police intimation for ${m.mlcNumber} to ${input.policeStation}` },
        tx,
      );
      return created;
    });
    return toIntimation(row);
  },

  async setReference(ctx: AuthedContext, caseId: string, intimationId: string, input: { version: number; referenceNumber: string }) {
    const row = await prisma.$transaction(async (tx) => {
      const m = await mlcOrThrow(ctx, caseId, tx);
      const before = await repo.findIntimation(ctx.user.branchId, m.id, intimationId, tx);
      if (!before) throw notFound('Police intimation');
      assertVersion('police intimation', before, input.version);
      const after = await repo.updateIntimation(intimationId, { referenceNumber: input.referenceNumber, updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'emergency_police_intimation',
          entityId: intimationId,
          patientId: m.patientId,
          summary: `Recorded police reference for ${m.mlcNumber}`,
          changes: { referenceNumber: { from: before.referenceNumber, to: input.referenceNumber } },
        },
        tx,
      );
      return after;
    });
    return toIntimation(row);
  },

  // The MLC register: every medico-legal case in a date range, with whether police were told.
  async register(ctx: AuthedContext, query: MlcRegisterQuery) {
    const hospital = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const range = {
      start: query.from ? dayRangeIn(hospital.timezone, query.from).start : undefined,
      end: query.to ? dayRangeIn(hospital.timezone, query.to).end : undefined,
    };
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { rows, total } = await repo.register(ctx.user.branchId, query, range, matches ? matches.data.map((p) => p.id) : null);
    const [patients, names, caseNumbers] = await Promise.all([
      patientsService.briefs(ctx, rows.map((r) => r.patientId)),
      usersService.names(ctx, rows.map((r) => r.markedBy)),
      emergencyRepository.caseNumbers(ctx.user.branchId, rows.map((r) => r.caseId)),
    ]);
    await auditService.record(ctx, { action: 'read', entity: 'emergency_mlc', entityId: ctx.user.branchId, summary: `Viewed the MLC register (${rows.length} of ${total} cases)` });
    return toPage(
      rows.map((r) => toMlc(r, patients.get(r.patientId), names, caseNumbers.get(r.caseId) ?? null)),
      total,
      query,
    );
  },
};
