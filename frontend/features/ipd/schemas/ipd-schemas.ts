import { z } from 'zod';

export const admitFormSchema = z.object({
  patientId: z.string().uuid('Please select a patient'),
  admittingDoctorId: z.string().uuid('Please select an admitting doctor'),
  departmentId: z.string().uuid().optional().nullable(),
  bedId: z.string().uuid('Please select an available bed'),
  reason: z.string().trim().min(1, 'Admission reason is required'),
  source: z.string().trim().default('DIRECT'),
  depositMinor: z.number().int().nonnegative().optional(),
  depositMode: z.enum(['CASH', 'CARD', 'UPI', 'BANK_TRANSFER']).optional(),
});

export type AdmitFormData = z.infer<typeof admitFormSchema>;

export const transferBedFormSchema = z.object({
  toBedId: z.string().uuid('Please select a target bed'),
  notes: z.string().trim().optional(),
});

export type TransferBedFormData = z.infer<typeof transferBedFormSchema>;

export const noteFormSchema = z.object({
  kind: z.enum(['ROUND', 'PROGRESS', 'NURSING']),
  note: z.string().trim().min(1, 'Please enter note content'),
});

export type NoteFormData = z.infer<typeof noteFormSchema>;

export const medicationOrderFormSchema = z.object({
  medicine: z.string().trim().min(1, 'Medicine name is required'),
  dose: z.string().trim().min(1, 'Dose is required (e.g. 500mg)'),
  route: z.string().trim().default('Oral'),
  frequency: z.string().trim().min(1, 'Frequency is required (e.g. TDS, BD)'),
  instructions: z.string().trim().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid start date (YYYY-MM-DD) is required'),
  stopDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid stop date (YYYY-MM-DD) is required').optional().or(z.literal('')),
});

export type MedicationOrderFormData = z.infer<typeof medicationOrderFormSchema>;

export const doseFormSchema = z.object({
  status: z.enum(['GIVEN', 'HELD', 'MISSED']),
  notes: z.string().trim().optional(),
});

export type DoseFormData = z.infer<typeof doseFormSchema>;

export const dischargeSummaryFormSchema = z.object({
  finalDiagnosis: z.string().trim().min(1, 'Final diagnosis is required'),
  treatmentGiven: z.string().trim().min(1, 'Treatment summary is required'),
  conditionAtDischarge: z.string().trim().min(1, 'Condition at discharge is required'),
  followUpAdvice: z.string().trim().optional(),
  medicinesAdvice: z.string().trim().optional(),
});

export type DischargeSummaryFormData = z.infer<typeof dischargeSummaryFormSchema>;

