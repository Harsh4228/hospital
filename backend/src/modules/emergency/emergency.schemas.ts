import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';
import { optionalPhoneSchema } from '../../common/phone.ts';

export const EMERGENCY_STATUSES = ['WAITING', 'IN_TREATMENT', 'ADMITTED', 'DISCHARGED', 'TRANSFERRED'] as const;
export type EmergencyCaseStatus = (typeof EMERGENCY_STATUSES)[number];

const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'UNKNOWN'] as const;

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const triageLevel = z.number().int().min(1, 'Choose a triage level from 1 to 5').max(5, 'Choose a triage level from 1 to 5');

export const idParams = z.object({ id: z.uuid() });
export const noteParams = z.object({ id: z.uuid(), noteId: z.uuid() });

// The board shows open cases (waiting or in treatment) unless a status is asked for.
export const listEmergencyCasesQuery = paginationQuery.extend({
  status: z.enum([...EMERGENCY_STATUSES, 'OPEN', 'ALL']).default('OPEN'),
  triageLevel: z.coerce.number().int().min(1).max(5).optional(),
  sort: sortQuery(['triageLevel', 'arrivalTime']),
});
export type ListEmergencyCasesQuery = z.infer<typeof listEmergencyCasesQuery>;

// Quick registration: a few fields, usable in seconds. Either an existing patient, or whatever is
// known about a new one (nothing but gender and an approximate age for an unconscious patient).
export const createEmergencyCaseSchema = z
  .object({
    patientId: z.uuid().nullish().transform((v) => v ?? null),
    newPatient: z
      .object({
        firstName: text(60),
        lastName: text(60),
        gender: z.enum(GENDERS).default('UNKNOWN'),
        ageYears: z.number().int().min(0, 'Enter an age from 0 to 130').max(130, 'Enter an age from 0 to 130'),
        phone: optionalPhoneSchema,
      })
      .nullish()
      .transform((v) => v ?? null),
    chiefComplaint: z.string().trim().min(1, 'Enter the main complaint').max(300),
    triageLevel,
    triageNotes: text(1000),
  })
  .refine((v) => (v.patientId === null) !== (v.newPatient === null), {
    message: 'Choose a registered patient, or enter what is known about a new one',
    path: ['patientId'],
  });
export type CreateEmergencyCaseInput = z.infer<typeof createEmergencyCaseSchema>;

// The desk completes a quick registration once the patient is identified.
export const completeEmergencyDetailsSchema = z
  .object({
    firstName: z.string().trim().min(1, 'Enter the first name').max(60),
    lastName: text(60),
    gender: z.enum(GENDERS),
    dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD').optional(),
    ageYears: z.number().int().min(0).max(130).optional(),
    phone: optionalPhoneSchema,
    version,
  })
  .refine((v) => v.dateOfBirth === undefined || v.ageYears === undefined, {
    message: 'Give either the date of birth or the age, not both',
    path: ['dateOfBirth'],
  });
export type CompleteEmergencyDetailsInput = z.infer<typeof completeEmergencyDetailsSchema>;

export const updateEmergencyTriageSchema = z.object({
  triageLevel,
  triageNotes: text(1000),
  version,
});
export type UpdateEmergencyTriageInput = z.infer<typeof updateEmergencyTriageSchema>;

export const createEmergencyNoteSchema = z.object({
  note: z.string().trim().min(1, 'Write the note').max(4000),
});
export type CreateEmergencyNoteInput = z.infer<typeof createEmergencyNoteSchema>;

export const markEmergencyNoteErrorSchema = z.object({
  reason: z.string().trim().min(3, 'Say why this note is wrong').max(300),
  version,
});
export type MarkEmergencyNoteErrorInput = z.infer<typeof markEmergencyNoteErrorSchema>;

// Status changes other than admission (which has its own route, through IPD).
export const updateEmergencyStatusSchema = z
  .object({
    status: z.enum(['IN_TREATMENT', 'DISCHARGED', 'TRANSFERRED']),
    // IN_TREATMENT: the treating doctor's login. Left out: the user, if they are a doctor.
    doctorId: z.string().uuid().nullish(),
    disposition: text(300),
    dispositionNotes: text(1000),
    version,
  })
  .refine((v) => v.status === 'IN_TREATMENT' || v.disposition !== null, {
    message: 'Say where the patient went or why they left',
    path: ['disposition'],
  });
export type UpdateEmergencyStatusInput = z.infer<typeof updateEmergencyStatusSchema>;

export const admitEmergencyCaseSchema = z.object({
  admittingDoctorId: z.uuid('Choose the admitting doctor'),
  bedId: z.uuid('Choose a free bed'),
  departmentId: z.uuid().nullish().transform((v) => v ?? null),
  reason: z.string().trim().min(1, 'Enter the reason for admission').max(500),
  version,
});
export type AdmitEmergencyCaseInput = z.infer<typeof admitEmergencyCaseSchema>;

export const SHIFTS = ['MORNING', 'EVENING', 'NIGHT'] as const;
export type Shift = (typeof SHIFTS)[number];

export const nurseTasksQuery = z.object({
  wardId: z.uuid().optional(),
  // Defaults to the shift running now, in the hospital's time zone.
  shift: z.enum(SHIFTS).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD').optional(),
});
export type NurseTasksQuery = z.infer<typeof nurseTasksQuery>;
