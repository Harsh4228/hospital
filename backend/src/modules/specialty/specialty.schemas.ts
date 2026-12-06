import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';

export const PREGNANCY_STATUSES = ['ONGOING', 'DELIVERED', 'CLOSED'] as const;
export const RISK_FLAGS = [
  'PREVIOUS_CSECTION',
  'HYPERTENSION',
  'GESTATIONAL_DIABETES',
  'DIABETES',
  'ANAEMIA',
  'MULTIPLE_PREGNANCY',
  'PREVIOUS_STILLBIRTH',
  'RH_NEGATIVE',
  'ELDERLY_PRIMI',
  'TEENAGE',
  'THYROID',
  'OTHER',
] as const;
export const PRESENTATIONS = ['CEPHALIC', 'BREECH', 'TRANSVERSE', 'OBLIQUE', 'NOT_DETERMINED'] as const;
export const OEDEMA_GRADES = ['NONE', 'MILD', 'MODERATE', 'SEVERE'] as const;
export const DIALYSIS_ACCESS = ['AV_FISTULA', 'AV_GRAFT', 'CATHETER'] as const;
export const PLAN_STATUSES = ['ACTIVE', 'COMPLETED', 'DISCONTINUED'] as const;

// ---- Rules -------------------------------------------------------------------------------------

// EDD by Naegele's rule: LMP + 280 days.
export const PREGNANCY_DAYS = 280;
// Antenatal BP at or above 140/90 is flagged (gestational hypertension / pre-eclampsia screen).
export const HIGH_BP_SYSTOLIC = 140;
export const HIGH_BP_DIASTOLIC = 90;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const isoDay = z.iso.date({ error: 'Enter a date as YYYY-MM-DD' });
const optionalInt = (min: number, max: number) => z.coerce.number().int().min(min).max(max).nullish().transform((v) => v ?? null);
const optionalDecimal = (min: number, max: number) => z.coerce.number().min(min).max(max).nullish().transform((v) => v ?? null);

export const idParams = z.object({ id: z.uuid() });
export const childParams = z.object({ id: z.uuid(), childId: z.uuid() });
export const markErrorBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

// ---- ANC ---------------------------------------------------------------------------------------

export const listPregnanciesQuery = paginationQuery.extend({
  status: z.enum(PREGNANCY_STATUSES).optional(),
  patientId: z.uuid().optional(),
  sort: sortQuery(['edd', 'createdAt']),
});

const obstetric = {
  gravida: z.coerce.number().int().min(1).max(20),
  para: z.coerce.number().int().min(0).max(20),
  living: z.coerce.number().int().min(0).max(20),
  abortions: z.coerce.number().int().min(0).max(20),
  riskFlags: z
    .array(z.enum(RISK_FLAGS))
    .max(RISK_FLAGS.length)
    .default([])
    .transform((list) => [...new Set(list)]),
  note: optionalText(500),
};

export const createPregnancyBody = z.object({
  patientId: z.uuid(),
  lmp: isoDay,
  // Leave out for LMP + 280 days.
  edd: isoDay.nullish().transform((v) => v ?? null),
  ...obstetric,
});

export const updatePregnancyBody = z.object({
  version,
  edd: isoDay,
  ...obstetric,
  status: z.enum(PREGNANCY_STATUSES),
  endedOn: isoDay.nullish().transform((v) => v ?? null),
  outcomeNote: optionalText(500),
});

export const createVisitBody = z
  .object({
    visitDate: isoDay,
    bpSystolic: optionalInt(50, 300),
    bpDiastolic: optionalInt(30, 200),
    weightKg: optionalDecimal(20, 250),
    fundalHeightCm: optionalInt(5, 60),
    fetalHeartRate: optionalInt(50, 250),
    presentation: z.enum(PRESENTATIONS).nullish().transform((v) => v ?? null),
    oedema: z.enum(OEDEMA_GRADES).nullish().transform((v) => v ?? null),
    note: optionalText(1000),
  })
  .refine((b) => (b.bpSystolic === null) === (b.bpDiastolic === null), { path: ['bpDiastolic'], message: 'Enter both numbers of the blood pressure' });

// ---- Dialysis ----------------------------------------------------------------------------------

export const listDialysisQuery = paginationQuery.extend({
  patientId: z.uuid().optional(),
  from: isoDay.optional(),
  to: isoDay.optional(),
  sort: sortQuery(['sessionDate']),
});

const bothOrNeither = (a: number | null, b: number | null) => (a === null) === (b === null);

export const createDialysisBody = z
  .object({
    patientId: z.uuid(),
    sessionDate: isoDay,
    machine: optionalText(60),
    accessType: z.enum(DIALYSIS_ACCESS),
    preWeightKg: z.coerce.number().min(10).max(250),
    postWeightKg: optionalDecimal(10, 250),
    preBpSystolic: optionalInt(50, 300),
    preBpDiastolic: optionalInt(30, 200),
    postBpSystolic: optionalInt(50, 300),
    postBpDiastolic: optionalInt(30, 200),
    ufGoalMl: optionalInt(0, 10000),
    ufRemovedMl: optionalInt(0, 10000),
    durationMinutes: optionalInt(1, 720),
    heparinUnits: optionalInt(0, 50000),
    complications: optionalText(500),
    // The nurse who ran the session; you when left out.
    nurseId: z.uuid().nullish().transform((v) => v ?? null),
    note: optionalText(1000),
  })
  .refine((b) => bothOrNeither(b.preBpSystolic, b.preBpDiastolic), { path: ['preBpDiastolic'], message: 'Enter both numbers of the blood pressure' })
  .refine((b) => bothOrNeither(b.postBpSystolic, b.postBpDiastolic), { path: ['postBpDiastolic'], message: 'Enter both numbers of the blood pressure' });

// ---- Physiotherapy -----------------------------------------------------------------------------

export const listPhysioPlansQuery = paginationQuery.extend({
  status: z.enum(PLAN_STATUSES).optional(),
  patientId: z.uuid().optional(),
  sort: sortQuery(['startDate', 'createdAt']),
});

const planFields = {
  diagnosis: z.string().trim().min(2, 'Enter the diagnosis').max(300),
  goals: z.string().trim().min(2, 'Enter the goals').max(1000),
  frequency: z.string().trim().min(2, 'Enter how often').max(60),
  plannedSessions: z.coerce.number().int().min(1).max(200),
  note: optionalText(500),
};

export const createPhysioPlanBody = z.object({ patientId: z.uuid(), startDate: isoDay, ...planFields });
export const updatePhysioPlanBody = z.object({ version, ...planFields, status: z.enum(PLAN_STATUSES) });

export const createPhysioSessionBody = z.object({
  sessionDate: isoDay,
  modalities: z.string().trim().min(2, 'Enter the modalities used').max(500),
  exercises: optionalText(1000),
  painBefore: optionalInt(0, 10),
  painAfter: optionalInt(0, 10),
  note: optionalText(1000),
});

export type MarkErrorInput = z.infer<typeof markErrorBody>;
export type ListPregnanciesQuery = z.infer<typeof listPregnanciesQuery>;
export type CreatePregnancyInput = z.infer<typeof createPregnancyBody>;
export type UpdatePregnancyInput = z.infer<typeof updatePregnancyBody>;
export type CreateVisitInput = z.infer<typeof createVisitBody>;
export type ListDialysisQuery = z.infer<typeof listDialysisQuery>;
export type CreateDialysisInput = z.infer<typeof createDialysisBody>;
export type ListPhysioPlansQuery = z.infer<typeof listPhysioPlansQuery>;
export type CreatePhysioPlanInput = z.infer<typeof createPhysioPlanBody>;
export type UpdatePhysioPlanInput = z.infer<typeof updatePhysioPlanBody>;
export type CreatePhysioSessionInput = z.infer<typeof createPhysioSessionBody>;
