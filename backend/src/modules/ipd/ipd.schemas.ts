import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';

export const IPD_ADMISSION_STATUSES = ['ADMITTED', 'DISCHARGED'] as const;
export type IpdAdmissionStatus = (typeof IPD_ADMISSION_STATUSES)[number];

export const IPD_NOTE_KINDS = ['ROUND', 'PROGRESS', 'NURSING'] as const;
export type IpdNoteKind = (typeof IPD_NOTE_KINDS)[number];

export const IPD_DOSE_STATUSES = ['GIVEN', 'HELD', 'MISSED'] as const;
export type IpdDoseStatus = (typeof IPD_DOSE_STATUSES)[number];

export const idParams = z.object({ id: z.string().uuid() });
export const noteParams = z.object({ id: z.string().uuid(), noteId: z.string().uuid() });
export const orderParams = z.object({ id: z.string().uuid(), orderId: z.string().uuid() });
export const doseParams = z.object({ id: z.string().uuid(), orderId: z.string().uuid(), doseId: z.string().uuid() });

export const listAdmissionsQuery = z.object({
  status: z.enum(IPD_ADMISSION_STATUSES).optional(),
  patientId: z.string().uuid().optional(),
  wardId: z.string().uuid().optional(),
  doctorId: z.string().uuid().optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(25),
});

export type ListAdmissionsQuery = z.infer<typeof listAdmissionsQuery>;

export const createIpdAdmissionSchema = z.object({
  patientId: z.string().uuid('Valid patient ID is required'),
  admittingDoctorId: z.string().uuid('Valid admitting doctor ID is required'),
  departmentId: z.string().uuid().optional().nullable(),
  bedId: z.string().uuid('Valid bed ID is required'),
  reason: z.string().trim().min(1, 'Admission reason is required'),
  source: z.string().trim().optional(),
  sourceVisitId: z.string().uuid().optional().nullable(),
  depositMinor: z.number().int().nonnegative().optional(),
  depositMode: z.enum(['CASH', 'CARD', 'UPI', 'BANK_TRANSFER']).optional(),
});

export type CreateIpdAdmissionInput = z.infer<typeof createIpdAdmissionSchema>;

export const transferIpdBedSchema = z.object({
  toBedId: z.string().uuid('Choose the new bed'),
  notes: z.string().trim().optional().nullable(),
});

export type TransferIpdBedInput = z.infer<typeof transferIpdBedSchema>;

export const createIpdNoteSchema = z.object({
  kind: z.enum(IPD_NOTE_KINDS),
  note: z.string().trim().min(1, 'Clinical note text is required'),
});

export type CreateIpdNoteInput = z.infer<typeof createIpdNoteSchema>;

export const markIpdNoteErrorSchema = z.object({
  reason: z.string().trim().min(1, 'Reason for marking note as error is required'),
});

export type MarkIpdNoteErrorInput = z.infer<typeof markIpdNoteErrorSchema>;

export const createIpdMedicationOrderSchema = z.object({
  medicineId: z.string().uuid().optional().nullable(),
  medicine: z.string().trim().min(1, 'Medicine name is required'),
  dose: z.string().trim().min(1, 'Dose is required'),
  route: z.string().trim().optional(),
  frequency: z.string().trim().min(1, 'Frequency is required'),
  instructions: z.string().trim().optional().nullable(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid start date (YYYY-MM-DD) is required'),
  stopDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid stop date (YYYY-MM-DD) is required').optional().nullable(),
}).refine((d) => !d.stopDate || d.stopDate >= d.startDate, { path: ['stopDate'], message: 'The stop date is before the start date' });

export type CreateIpdMedicationOrderInput = z.infer<typeof createIpdMedicationOrderSchema>;

export const stopIpdMedicationOrderSchema = z.object({
  reason: z.string().trim().min(1, 'Reason for stopping medication order is required'),
});

export type StopIpdMedicationOrderInput = z.infer<typeof stopIpdMedicationOrderSchema>;

export const recordIpdMedicationDoseSchema = z
  .object({
    dueTime: z.coerce.date(),
    status: z.enum(IPD_DOSE_STATUSES),
    notes: z.string().trim().optional().nullable(),
  })
  .refine((d) => d.status === 'GIVEN' || Boolean(d.notes), {
    path: ['notes'],
    message: 'Give the reason the dose was held or missed',
  });

export type RecordIpdMedicationDoseInput = z.infer<typeof recordIpdMedicationDoseSchema>;

export const createIpdDischargeSummarySchema = z.object({
  finalDiagnosis: z.string().trim().min(1, 'Final diagnosis is required'),
  treatmentGiven: z.string().trim().min(1, 'Treatment given summary is required'),
  conditionAtDischarge: z.string().trim().min(1, 'Condition at discharge is required'),
  followUpAdvice: z.string().trim().optional().nullable(),
  medicinesAdvice: z.string().trim().optional().nullable(),
});

export type CreateIpdDischargeSummaryInput = z.infer<typeof createIpdDischargeSummarySchema>;

export const markIpdDoseErrorSchema = z.object({
  reason: z.string().trim().min(1, 'Give the reason this dose record is wrong'),
});

export type MarkIpdDoseErrorInput = z.infer<typeof markIpdDoseErrorSchema>;

export const finaliseIpdBillSchema = z.object({ version });

export type FinaliseIpdBillInput = z.infer<typeof finaliseIpdBillSchema>;

export const dischargeIpdAdmissionSchema = z.object({
  version,
  // Needed only when a balance is still unpaid: why the patient is cleared anyway.
  unpaidReason: z.string().trim().min(1).max(500).optional().nullable(),
});

export type DischargeIpdAdmissionInput = z.infer<typeof dischargeIpdAdmissionSchema>;
