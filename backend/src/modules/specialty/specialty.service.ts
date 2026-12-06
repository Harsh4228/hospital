import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { SpecialtyAncVisit, SpecialtyDialysisSession, SpecialtyPhysioSession } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { specialtyRepository as repo, type PlanWithSessions, type PregnancyWithVisits } from './specialty.repository.ts';
import {
  HIGH_BP_DIASTOLIC,
  HIGH_BP_SYSTOLIC,
  PREGNANCY_DAYS,
  type CreateDialysisInput,
  type CreatePhysioPlanInput,
  type CreatePhysioSessionInput,
  type CreatePregnancyInput,
  type CreateVisitInput,
  type ListDialysisQuery,
  type ListPhysioPlansQuery,
  type ListPregnanciesQuery,
  type MarkErrorInput,
  type UpdatePhysioPlanInput,
  type UpdatePregnancyInput,
} from './specialty.schemas.ts';

const DAY = 86_400_000;
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const isoDayOrNull = (date: Date | null) => (date ? isoDay(date) : null);
const addDays = (day: string, days: number) => isoDay(new Date(dayDate(day).getTime() + days * DAY));
const daysBetween = (from: string, to: string) => Math.round((dayDate(to).getTime() - dayDate(from).getTime()) / DAY);
const num = (value: { toString(): string } | null) => (value === null ? null : Number(value));
const errorMark = (ctx: AuthedContext, reason: string) => ({ errorReason: reason, errorBy: ctx.user.id, errorAt: new Date() });

// ---- Rules -------------------------------------------------------------------------------------

// Naegele's rule: the expected date of delivery is 280 days after the first day of the last period.
export const eddFromLmp = (lmp: string) => addDays(lmp, PREGNANCY_DAYS);

// Gestational age on a day, from the EDD (so a scan-corrected EDD corrects it): 280 days less the
// days still to go. Null before the pregnancy began.
export function gestationalAge(edd: string, day: string) {
  const total = PREGNANCY_DAYS - daysBetween(day, edd);
  if (total < 0) return null;
  return { weeks: Math.floor(total / 7), days: total % 7, totalDays: total };
}

// Antenatal BP of 140/90 or above, either number.
export const isHighBp = (systolic: number | null, diastolic: number | null) =>
  (systolic !== null && systolic >= HIGH_BP_SYSTOLIC) || (diastolic !== null && diastolic >= HIGH_BP_DIASTOLIC);

// Weight taken off in the session: pre minus post, to 0.1 kg. Null until the post weight is in.
export const weightLoss = (preKg: number, postKg: number | null) => (postKg === null ? null : Math.round((preKg - postKg) * 10) / 10);

// ---- Shapes ------------------------------------------------------------------------------------

type PatientRef = { id: string; mrn: string; fullName: string };
const patientRef = (patients: Map<string, PatientRef>, id: string) => patients.get(id) ?? { id, mrn: '', fullName: 'Unknown patient' };
const errorFields = (r: { enteredInError: boolean; errorReason: string | null; errorAt: Date | null }) => ({ enteredInError: r.enteredInError, errorReason: r.errorReason, errorAt: r.errorAt });

async function today(ctx: AuthedContext) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  return todayIn(timezone);
}

function toVisit(v: SpecialtyAncVisit, edd: string, names: Map<string, string>) {
  return {
    id: v.id,
    visitDate: isoDay(v.visitDate),
    gestation: gestationalAge(edd, isoDay(v.visitDate)),
    bpSystolic: v.bpSystolic,
    bpDiastolic: v.bpDiastolic,
    highBp: isHighBp(v.bpSystolic, v.bpDiastolic),
    weightKg: num(v.weightKg),
    fundalHeightCm: v.fundalHeightCm,
    fetalHeartRate: v.fetalHeartRate,
    presentation: v.presentation,
    oedema: v.oedema,
    note: v.note,
    recordedByName: v.createdBy ? (names.get(v.createdBy) ?? null) : null,
    ...errorFields(v),
    createdAt: v.createdAt,
    version: v.version,
  };
}

function toPregnancy(p: PregnancyWithVisits, patients: Map<string, PatientRef>, names: Map<string, string>, day: string) {
  const edd = isoDay(p.edd);
  const lmp = isoDay(p.lmp);
  const valid = p.visits.filter((v) => !v.enteredInError);
  return {
    id: p.id,
    patient: patientRef(patients, p.patientId),
    lmp,
    edd,
    eddCorrected: edd !== eddFromLmp(lmp),
    gravida: p.gravida,
    para: p.para,
    living: p.living,
    abortions: p.abortions,
    riskFlags: p.riskFlags,
    status: p.status,
    endedOn: isoDayOrNull(p.endedOn),
    outcomeNote: p.outcomeNote,
    note: p.note,
    gestationToday: p.status === 'ONGOING' ? gestationalAge(edd, day) : null,
    visitCount: valid.length,
    lastVisitDate: valid.length > 0 ? isoDay(valid[valid.length - 1]!.visitDate) : null,
    highBpVisits: valid.filter((v) => isHighBp(v.bpSystolic, v.bpDiastolic)).length,
    ...errorFields(p),
    createdAt: p.createdAt,
    version: p.version,
    visits: p.visits.map((v) => toVisit(v, edd, names)),
  };
}

function toDialysis(s: SpecialtyDialysisSession, patients: Map<string, PatientRef>, names: Map<string, string>) {
  const pre = Number(s.preWeightKg);
  const post = num(s.postWeightKg);
  return {
    id: s.id,
    patient: patientRef(patients, s.patientId),
    sessionDate: isoDay(s.sessionDate),
    machine: s.machine,
    accessType: s.accessType,
    preWeightKg: pre,
    postWeightKg: post,
    weightLossKg: weightLoss(pre, post),
    preBpSystolic: s.preBpSystolic,
    preBpDiastolic: s.preBpDiastolic,
    postBpSystolic: s.postBpSystolic,
    postBpDiastolic: s.postBpDiastolic,
    ufGoalMl: s.ufGoalMl,
    ufRemovedMl: s.ufRemovedMl,
    durationMinutes: s.durationMinutes,
    heparinUnits: s.heparinUnits,
    complications: s.complications,
    nurse: { id: s.nurseId, name: names.get(s.nurseId) ?? null },
    note: s.note,
    ...errorFields(s),
    createdAt: s.createdAt,
    version: s.version,
  };
}

function toSession(s: SpecialtyPhysioSession, names: Map<string, string>) {
  return {
    id: s.id,
    sessionDate: isoDay(s.sessionDate),
    modalities: s.modalities,
    exercises: s.exercises,
    painBefore: s.painBefore,
    painAfter: s.painAfter,
    note: s.note,
    recordedByName: s.createdBy ? (names.get(s.createdBy) ?? null) : null,
    ...errorFields(s),
    createdAt: s.createdAt,
    version: s.version,
  };
}

function toPlan(p: PlanWithSessions, patients: Map<string, PatientRef>, names: Map<string, string>) {
  return {
    id: p.id,
    patient: patientRef(patients, p.patientId),
    diagnosis: p.diagnosis,
    goals: p.goals,
    frequency: p.frequency,
    plannedSessions: p.plannedSessions,
    sessionsDone: p.sessions.filter((s) => !s.enteredInError).length,
    startDate: isoDay(p.startDate),
    status: p.status,
    note: p.note,
    ...errorFields(p),
    createdAt: p.createdAt,
    version: p.version,
    sessions: p.sessions.map((s) => toSession(s, names)),
  };
}

async function presentPregnancies(ctx: AuthedContext, rows: PregnancyWithVisits[]) {
  const [patients, names, day] = await Promise.all([
    patientsService.briefs(ctx, rows.map((r) => r.patientId)),
    usersService.names(ctx, rows.flatMap((r) => r.visits.map((v) => v.createdBy))),
    today(ctx),
  ]);
  return rows.map((r) => toPregnancy(r, patients, names, day));
}

async function presentDialysis(ctx: AuthedContext, rows: SpecialtyDialysisSession[]) {
  const [patients, names] = await Promise.all([patientsService.briefs(ctx, rows.map((r) => r.patientId)), usersService.names(ctx, rows.map((r) => r.nurseId))]);
  return rows.map((r) => toDialysis(r, patients, names));
}

async function presentPlans(ctx: AuthedContext, rows: PlanWithSessions[]) {
  const [patients, names] = await Promise.all([
    patientsService.briefs(ctx, rows.map((r) => r.patientId)),
    usersService.names(ctx, rows.flatMap((r) => r.sessions.map((s) => s.createdBy))),
  ]);
  return rows.map((r) => toPlan(r, patients, names));
}

const one = async <T, R>(present: (ctx: AuthedContext, rows: T[]) => Promise<R[]>, ctx: AuthedContext, row: T) => (await present(ctx, [row]))[0]!;

// A search finds records by the patient's name or MRN.
async function searchPatients(ctx: AuthedContext, search: string | undefined) {
  if (!search) return null;
  const matches = await patientsService.search(ctx, { search, page: 1, pageSize: 50, sort: undefined });
  return matches.data.map((p: { id: string }) => p.id);
}

async function livePatient(ctx: AuthedContext, patientId: string) {
  const patient = await patientsService.brief(ctx, patientId);
  if (patient.deceasedAt) throw businessRule('PATIENT_DECEASED', 'This patient has died.');
  return patient;
}

function assertNotFuture(day: string, todayDay: string, what: string) {
  if (day > todayDay) throw businessRule('INVALID_DATE', `The ${what} cannot be in the future.`);
}

function assertNotInError(row: { enteredInError: boolean }, what: string) {
  if (row.enteredInError) throw businessRule('ENTERED_IN_ERROR', `This ${what} is marked entered in error and cannot be changed.`);
}

function assertObstetricCounts(input: { gravida: number; para: number; abortions: number }) {
  // Gravida counts this pregnancy, so earlier deliveries and losses are at most gravida - 1.
  if (input.para + input.abortions > input.gravida - 1) {
    throw businessRule('OBSTETRIC_COUNTS', 'Para plus abortions cannot be more than gravida less this pregnancy.');
  }
}

async function pregnancyOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findPregnancy(ctx.user.branchId, id, db);
  if (!row) throw notFound('Pregnancy');
  return row;
}

async function dialysisOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findDialysis(ctx.user.branchId, id, db);
  if (!row) throw notFound('Dialysis session');
  return row;
}

async function planOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findPlan(ctx.user.branchId, id, db);
  if (!row) throw notFound('Physiotherapy plan');
  return row;
}

const inErrorChange = { enteredInError: { from: false, to: true } };

// ---- Service -----------------------------------------------------------------------------------

export const specialtyService = {
  // ---- ANC -------------------------------------------------------------------------------------

  async listPregnancies(ctx: AuthedContext, query: ListPregnanciesQuery) {
    const { rows, total } = await repo.listPregnancies(ctx.user.branchId, query, await searchPatients(ctx, query.search));
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'anc_pregnancy', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed antenatal records of a patient' });
    }
    return toPage(await presentPregnancies(ctx, rows), total, query);
  },

  async getPregnancy(ctx: AuthedContext, id: string) {
    const row = await pregnancyOrThrow(ctx, id);
    const pregnancy = await one(presentPregnancies, ctx, row);
    await auditService.record(ctx, { action: 'read', entity: 'anc_pregnancy', entityId: id, patientId: row.patientId, summary: 'Viewed an antenatal record' });
    return pregnancy;
  },

  async createPregnancy(ctx: AuthedContext, input: CreatePregnancyInput) {
    const patient = await livePatient(ctx, input.patientId);
    if (patient.gender === 'MALE') throw businessRule('NOT_FEMALE', 'An antenatal record needs a female patient.');
    const day = await today(ctx);
    assertNotFuture(input.lmp, day, 'last menstrual period');
    const edd = input.edd ?? eddFromLmp(input.lmp);
    if (edd <= input.lmp) throw businessRule('INVALID_DATE', 'The expected date of delivery must be after the last period.');
    assertObstetricCounts(input);
    const row = await prisma.$transaction(async (tx) => {
      await repo.lockPatient(patient.id, tx);
      if (await repo.findOngoingPregnancy(ctx.user.branchId, patient.id, tx)) {
        throw businessRule('PREGNANCY_ONGOING', 'This patient already has an ongoing pregnancy. Close it before starting another.');
      }
      const created = await repo.createPregnancy(
        {
          ...scope(ctx),
          ...stamp(ctx),
          patientId: patient.id,
          lmp: dayDate(input.lmp),
          edd: dayDate(edd),
          gravida: input.gravida,
          para: input.para,
          living: input.living,
          abortions: input.abortions,
          riskFlags: input.riskFlags,
          note: input.note,
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'anc_pregnancy', entityId: created.id, patientId: patient.id, summary: `Started antenatal record for ${patient.fullName} (${patient.mrn}): G${input.gravida} P${input.para}, EDD ${edd}` },
        tx,
      );
      return created;
    });
    return one(presentPregnancies, ctx, row);
  },

  // Edits the record, or ends it (status DELIVERED or CLOSED, endedOn defaults to today).
  async updatePregnancy(ctx: AuthedContext, id: string, input: UpdatePregnancyInput) {
    assertObstetricCounts(input);
    const day = await today(ctx);
    const row = await prisma.$transaction(async (tx) => {
      const before = await pregnancyOrThrow(ctx, id, tx);
      assertVersion('pregnancy', before, input.version);
      assertNotInError(before, 'pregnancy');
      if (before.status !== 'ONGOING') throw businessRule('PREGNANCY_ENDED', 'This pregnancy is closed and can no longer be changed.');
      if (input.edd <= isoDay(before.lmp)) throw businessRule('INVALID_DATE', 'The expected date of delivery must be after the last period.');
      const ending = input.status !== 'ONGOING';
      const endedOn = ending ? (input.endedOn ?? day) : null;
      if (endedOn) assertNotFuture(endedOn, day, 'end date');
      const after = await repo.updatePregnancy(
        id,
        {
          edd: dayDate(input.edd),
          gravida: input.gravida,
          para: input.para,
          living: input.living,
          abortions: input.abortions,
          riskFlags: input.riskFlags,
          note: input.note,
          status: input.status,
          endedOn: endedOn ? dayDate(endedOn) : null,
          outcomeNote: ending ? input.outcomeNote : null,
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'anc_pregnancy',
          entityId: id,
          patientId: before.patientId,
          summary: ending ? `Marked pregnancy ${input.status.toLowerCase()}` : 'Updated antenatal record',
          changes: diffChanges(
            { edd: isoDay(before.edd), gravida: before.gravida, para: before.para, living: before.living, abortions: before.abortions, riskFlags: before.riskFlags.join(','), status: before.status },
            { edd: input.edd, gravida: input.gravida, para: input.para, living: input.living, abortions: input.abortions, riskFlags: input.riskFlags.join(','), status: input.status },
            ['edd', 'gravida', 'para', 'living', 'abortions', 'riskFlags', 'status'],
          ),
        },
        tx,
      );
      return after;
    });
    return one(presentPregnancies, ctx, row);
  },

  async markPregnancyError(ctx: AuthedContext, id: string, input: MarkErrorInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await pregnancyOrThrow(ctx, id, tx);
      assertVersion('pregnancy', before, input.version);
      if (before.enteredInError) throw businessRule('ALREADY_IN_ERROR', 'This record is already marked entered in error.');
      const after = await repo.markPregnancyError(id, errorMark(ctx, input.reason), input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'anc_pregnancy', entityId: id, patientId: before.patientId, summary: `Marked antenatal record entered in error: ${input.reason}`, changes: inErrorChange },
        tx,
      );
      return after;
    });
    return one(presentPregnancies, ctx, row);
  },

  async addVisit(ctx: AuthedContext, pregnancyId: string, input: CreateVisitInput) {
    assertNotFuture(input.visitDate, await today(ctx), 'visit date');
    const row = await prisma.$transaction(async (tx) => {
      const pregnancy = await pregnancyOrThrow(ctx, pregnancyId, tx);
      assertNotInError(pregnancy, 'pregnancy');
      if (pregnancy.status !== 'ONGOING') throw businessRule('PREGNANCY_ENDED', 'Visits can be added only to an ongoing pregnancy.');
      if (input.visitDate < isoDay(pregnancy.lmp)) throw businessRule('INVALID_DATE', 'The visit cannot be before the last period.');
      const visit = await repo.createVisit({ ...scope(ctx), ...stamp(ctx), pregnancyId, patientId: pregnancy.patientId, ...input, visitDate: dayDate(input.visitDate) }, tx);
      const ga = gestationalAge(isoDay(pregnancy.edd), input.visitDate);
      const bp = input.bpSystolic !== null ? `, BP ${input.bpSystolic}/${input.bpDiastolic}${isHighBp(input.bpSystolic, input.bpDiastolic) ? ' (high)' : ''}` : '';
      await auditService.record(
        ctx,
        { action: 'create', entity: 'anc_visit', entityId: visit.id, patientId: pregnancy.patientId, summary: `Recorded antenatal visit on ${input.visitDate}${ga ? ` at ${ga.weeks}+${ga.days} weeks` : ''}${bp}` },
        tx,
      );
      return pregnancyOrThrow(ctx, pregnancyId, tx);
    });
    return one(presentPregnancies, ctx, row);
  },

  async markVisitError(ctx: AuthedContext, pregnancyId: string, visitId: string, input: MarkErrorInput) {
    const row = await prisma.$transaction(async (tx) => {
      const pregnancy = await pregnancyOrThrow(ctx, pregnancyId, tx);
      const before = await repo.findVisit(pregnancy.id, visitId, tx);
      if (!before) throw notFound('Antenatal visit');
      assertVersion('antenatal visit', before, input.version);
      if (before.enteredInError) throw businessRule('ALREADY_IN_ERROR', 'This visit is already marked entered in error.');
      await repo.markVisitError(visitId, errorMark(ctx, input.reason), input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'anc_visit', entityId: visitId, patientId: pregnancy.patientId, summary: `Marked antenatal visit of ${isoDay(before.visitDate)} entered in error: ${input.reason}`, changes: inErrorChange },
        tx,
      );
      return pregnancyOrThrow(ctx, pregnancyId, tx);
    });
    return one(presentPregnancies, ctx, row);
  },

  // ---- Dialysis --------------------------------------------------------------------------------

  async listDialysis(ctx: AuthedContext, query: ListDialysisQuery) {
    const range = { ...(query.from ? { gte: dayDate(query.from) } : {}), ...(query.to ? { lte: dayDate(query.to) } : {}) };
    const { rows, total } = await repo.listDialysis(ctx.user.branchId, query, await searchPatients(ctx, query.search), range);
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'dialysis_session', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed dialysis sessions of a patient' });
    }
    return toPage(await presentDialysis(ctx, rows), total, query);
  },

  async getDialysis(ctx: AuthedContext, id: string) {
    const row = await dialysisOrThrow(ctx, id);
    const session = await one(presentDialysis, ctx, row);
    await auditService.record(ctx, { action: 'read', entity: 'dialysis_session', entityId: id, patientId: row.patientId, summary: 'Viewed a dialysis session' });
    return session;
  },

  async createDialysis(ctx: AuthedContext, input: CreateDialysisInput) {
    const patient = await livePatient(ctx, input.patientId);
    assertNotFuture(input.sessionDate, await today(ctx), 'session date');
    const nurseId = input.nurseId ?? ctx.user.id;
    if (nurseId !== ctx.user.id && !(await usersService.names(ctx, [nurseId])).has(nurseId)) throw businessRule('UNKNOWN_NURSE', 'Choose a nurse from this hospital.');
    const row = await prisma.$transaction(async (tx) => {
      const created = await repo.createDialysis({ ...scope(ctx), ...stamp(ctx), ...input, patientId: patient.id, nurseId, sessionDate: dayDate(input.sessionDate) }, tx);
      const loss = weightLoss(input.preWeightKg, input.postWeightKg);
      await auditService.record(
        ctx,
        { action: 'create', entity: 'dialysis_session', entityId: created.id, patientId: patient.id, summary: `Recorded dialysis session on ${input.sessionDate} for ${patient.fullName} (${patient.mrn})${loss !== null ? `, ${loss} kg off` : ''}` },
        tx,
      );
      return created;
    });
    return one(presentDialysis, ctx, row);
  },

  async markDialysisError(ctx: AuthedContext, id: string, input: MarkErrorInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await dialysisOrThrow(ctx, id, tx);
      assertVersion('dialysis session', before, input.version);
      if (before.enteredInError) throw businessRule('ALREADY_IN_ERROR', 'This session is already marked entered in error.');
      const after = await repo.markDialysisError(id, errorMark(ctx, input.reason), input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'dialysis_session', entityId: id, patientId: before.patientId, summary: `Marked dialysis session of ${isoDay(before.sessionDate)} entered in error: ${input.reason}`, changes: inErrorChange },
        tx,
      );
      return after;
    });
    return one(presentDialysis, ctx, row);
  },

  // ---- Physiotherapy ---------------------------------------------------------------------------

  async listPlans(ctx: AuthedContext, query: ListPhysioPlansQuery) {
    const { rows, total } = await repo.listPlans(ctx.user.branchId, query, await searchPatients(ctx, query.search));
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'physio_plan', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed physiotherapy plans of a patient' });
    }
    return toPage(await presentPlans(ctx, rows), total, query);
  },

  async getPlan(ctx: AuthedContext, id: string) {
    const row = await planOrThrow(ctx, id);
    const plan = await one(presentPlans, ctx, row);
    await auditService.record(ctx, { action: 'read', entity: 'physio_plan', entityId: id, patientId: row.patientId, summary: 'Viewed a physiotherapy plan' });
    return plan;
  },

  async createPlan(ctx: AuthedContext, input: CreatePhysioPlanInput) {
    const patient = await livePatient(ctx, input.patientId);
    const row = await prisma.$transaction(async (tx) => {
      const created = await repo.createPlan({ ...scope(ctx), ...stamp(ctx), ...input, patientId: patient.id, startDate: dayDate(input.startDate) }, tx);
      await auditService.record(
        ctx,
        { action: 'create', entity: 'physio_plan', entityId: created.id, patientId: patient.id, summary: `Started physiotherapy plan for ${patient.fullName} (${patient.mrn}): ${input.diagnosis}, ${input.plannedSessions} sessions` },
        tx,
      );
      return created;
    });
    return one(presentPlans, ctx, row);
  },

  async updatePlan(ctx: AuthedContext, id: string, input: UpdatePhysioPlanInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await planOrThrow(ctx, id, tx);
      assertVersion('physiotherapy plan', before, input.version);
      assertNotInError(before, 'plan');
      const { version, ...data } = input;
      const after = await repo.updatePlan(id, { ...data, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'physio_plan',
          entityId: id,
          patientId: before.patientId,
          summary: 'Updated physiotherapy plan',
          changes: diffChanges({ diagnosis: before.diagnosis, goals: before.goals, frequency: before.frequency, plannedSessions: before.plannedSessions, status: before.status, note: before.note }, data, ['diagnosis', 'goals', 'frequency', 'plannedSessions', 'status', 'note']),
        },
        tx,
      );
      return after;
    });
    return one(presentPlans, ctx, row);
  },

  async markPlanError(ctx: AuthedContext, id: string, input: MarkErrorInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await planOrThrow(ctx, id, tx);
      assertVersion('physiotherapy plan', before, input.version);
      if (before.enteredInError) throw businessRule('ALREADY_IN_ERROR', 'This plan is already marked entered in error.');
      const after = await repo.markPlanError(id, errorMark(ctx, input.reason), input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'physio_plan', entityId: id, patientId: before.patientId, summary: `Marked physiotherapy plan entered in error: ${input.reason}`, changes: inErrorChange },
        tx,
      );
      return after;
    });
    return one(presentPlans, ctx, row);
  },

  async addSession(ctx: AuthedContext, planId: string, input: CreatePhysioSessionInput) {
    assertNotFuture(input.sessionDate, await today(ctx), 'session date');
    const row = await prisma.$transaction(async (tx) => {
      const plan = await planOrThrow(ctx, planId, tx);
      assertNotInError(plan, 'plan');
      if (plan.status !== 'ACTIVE') throw businessRule('PLAN_CLOSED', 'Sessions can be added only to an active plan.');
      if (input.sessionDate < isoDay(plan.startDate)) throw businessRule('INVALID_DATE', 'The session cannot be before the plan started.');
      const session = await repo.createSession({ ...scope(ctx), ...stamp(ctx), planId, patientId: plan.patientId, ...input, sessionDate: dayDate(input.sessionDate) }, tx);
      const done = plan.sessions.filter((s) => !s.enteredInError).length + 1;
      await auditService.record(
        ctx,
        { action: 'create', entity: 'physio_session', entityId: session.id, patientId: plan.patientId, summary: `Recorded physiotherapy session ${done} of ${plan.plannedSessions} on ${input.sessionDate}` },
        tx,
      );
      return planOrThrow(ctx, planId, tx);
    });
    return one(presentPlans, ctx, row);
  },

  async markSessionError(ctx: AuthedContext, planId: string, sessionId: string, input: MarkErrorInput) {
    const row = await prisma.$transaction(async (tx) => {
      const plan = await planOrThrow(ctx, planId, tx);
      const before = await repo.findSession(plan.id, sessionId, tx);
      if (!before) throw notFound('Physiotherapy session');
      assertVersion('physiotherapy session', before, input.version);
      if (before.enteredInError) throw businessRule('ALREADY_IN_ERROR', 'This session is already marked entered in error.');
      await repo.markSessionError(sessionId, errorMark(ctx, input.reason), input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'physio_session', entityId: sessionId, patientId: plan.patientId, summary: `Marked physiotherapy session of ${isoDay(before.sessionDate)} entered in error: ${input.reason}`, changes: inErrorChange },
        tx,
      );
      return planOrThrow(ctx, planId, tx);
    });
    return one(presentPlans, ctx, row);
  },
};
