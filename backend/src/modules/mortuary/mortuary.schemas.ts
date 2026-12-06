import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';
import { phoneSchema } from '../../common/phone.ts';

export const CASE_SOURCES = ['IPD_DEATH', 'EMERGENCY', 'BROUGHT_DEAD'] as const;
export const CASE_STATUSES = ['IN_STORAGE', 'RELEASED'] as const;
export const RECEIVER_ID_TYPES = ['AADHAAR', 'PAN', 'VOTER_ID', 'PASSPORT', 'DRIVING_LICENCE', 'OTHER'] as const;
export type ReceiverIdType = (typeof RECEIVER_ID_TYPES)[number];
export const MANNERS_OF_DEATH = ['NATURAL', 'ACCIDENT', 'SUICIDE', 'HOMICIDE', 'PENDING_INVESTIGATION'] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const idParams = z.object({ id: z.uuid() });

// ---- Chambers ----------------------------------------------------------------------------------

const chamberCode = z.string().trim().min(1, 'Enter the chamber code').max(20).transform((v) => v.toUpperCase());

export const createChamberBody = z.object({ code: chamberCode, note: optionalText(300) });

export const updateChamberBody = z.object({ version, code: chamberCode, maintenance: z.boolean(), note: optionalText(300) });

// ---- Cases -------------------------------------------------------------------------------------

export const listCasesQuery = paginationQuery.extend({
  status: z.enum(CASE_STATUSES).optional(),
  sort: sortQuery(['caseNumber', 'admittedAt', 'timeOfDeath']),
});

const policeFields = {
  isMlc: z.boolean(),
  policeStation: optionalText(120),
  firNumber: optionalText(60),
};
const needsStation = (b: { isMlc: boolean; policeStation: string | null }) => !b.isMlc || !!b.policeStation;
const stationRule = { path: ['policeStation'], message: 'Enter the police station for a medico-legal case' };

export const admitBody = z
  .object({
    patientId: z.uuid().nullish().transform((v) => v ?? null),
    unknownDescription: optionalText(500),
    timeOfDeath: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
    causeOfDeath: optionalText(1000),
    source: z.enum(CASE_SOURCES),
    ...policeFields,
    emergencyCaseId: z.uuid().nullish().transform((v) => v ?? null),
    chamberId: z.uuid().nullish().transform((v) => v ?? null),
    postMortemRequested: z.boolean().default(false),
  })
  .refine((b) => !!b.patientId || !!b.unknownDescription, { path: ['unknownDescription'], message: 'Choose the patient, or describe the unknown person' })
  .refine(needsStation, stationRule);

export const updateCaseBody = z
  .object({
    version,
    causeOfDeath: optionalText(1000),
    ...policeFields,
    postMortemRequested: z.boolean(),
    postMortemDone: z.boolean(),
  })
  .refine(needsStation, stationRule);

export const moveChamberBody = z.object({ version, chamberId: z.uuid() });

export const certificateBody = z.object({
  version,
  immediateCause: z.string().trim().min(2, 'Enter the immediate cause').max(300),
  immediateInterval: optionalText(60),
  antecedentCause: optionalText(300),
  antecedentInterval: optionalText(60),
  underlyingCause: optionalText(300),
  underlyingInterval: optionalText(60),
  otherConditions: optionalText(500),
  mannerOfDeath: z.enum(MANNERS_OF_DEATH),
  certifyingDoctorName: z.string().trim().min(2, 'Enter the certifying doctor').max(120),
  certifyingDoctorRegNo: optionalText(40),
});

export const releaseBody = z.object({
  version,
  receiverName: z.string().trim().min(2, 'Enter who receives the body').max(120),
  receiverRelation: z.string().trim().min(2, 'Enter the relation').max(60),
  receiverIdType: z.enum(RECEIVER_ID_TYPES),
  receiverIdNumber: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^[A-Z0-9/]{4,30}$/, 'Use 4 to 30 letters or numbers')),
  receiverPhone: phoneSchema,
  witnessName: z.string().trim().min(2, 'Enter the witness').max(120),
  releasedAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
  policeNocReference: optionalText(80),
  note: optionalText(500),
});

export type CreateChamberInput = z.infer<typeof createChamberBody>;
export type UpdateChamberInput = z.infer<typeof updateChamberBody>;
export type ListCasesQuery = z.infer<typeof listCasesQuery>;
export type AdmitInput = z.infer<typeof admitBody>;
export type UpdateCaseInput = z.infer<typeof updateCaseBody>;
export type CertificateInput = z.infer<typeof certificateBody>;
export type ReleaseInput = z.infer<typeof releaseBody>;
