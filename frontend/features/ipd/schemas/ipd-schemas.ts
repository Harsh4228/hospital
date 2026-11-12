import { z } from 'zod';

export const admitFormSchema = z.object({
  patientId: z.string().uuid('Choose the patient'),
  admittingDoctorId: z.string().uuid('Choose the admitting doctor'),
  departmentId: z.string().uuid().optional().nullable(),
  bedId: z.string().uuid('Choose a free bed'),
  reason: z.string().trim().min(1, 'Enter the reason for admission'),
  source: z.string().trim().default('DIRECT'),
  depositMinor: z.number().int().nonnegative().optional(),
  depositMode: z.enum(['CASH', 'CARD', 'UPI', 'BANK_TRANSFER']).optional(),
});

export type AdmitFormData = z.infer<typeof admitFormSchema>;

export const transferBedFormSchema = z.object({
  toBedId: z.string().uuid('Choose the new bed'),
  notes: z.string().trim().optional(),
});

export type TransferBedFormData = z.infer<typeof transferBedFormSchema>;

export const noteFormSchema = z.object({
  kind: z.enum(['ROUND', 'PROGRESS', 'NURSING']),
  note: z.string().trim().min(1, 'Enter the note'),
});

export type NoteFormData = z.infer<typeof noteFormSchema>;

export const medicationOrderFormSchema = z.object({
  medicine: z.string().trim().min(1, 'Enter the medicine'),
  dose: z.string().trim().min(1, 'Enter the dose, for example 500 mg'),
  route: z.string().trim().default('Oral'),
  frequency: z.string().trim().min(1, 'Enter how often, for example TDS'),
  instructions: z.string().trim().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter the start date'),
  stopDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter the stop date').optional().or(z.literal('')),
});

export type MedicationOrderFormData = z.infer<typeof medicationOrderFormSchema>;

export const doseFormSchema = z.object({
  status: z.enum(['GIVEN', 'HELD', 'MISSED']),
  notes: z.string().trim().optional(),
});

export type DoseFormData = z.infer<typeof doseFormSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

// The doctor's discharge summary. Empty advice is sent as null.
export const dischargeSummaryFormSchema = z.object({
  finalDiagnosis: z.string().trim().min(1, 'Enter the final diagnosis').max(2000),
  treatmentGiven: z.string().trim().min(1, 'Enter the treatment given').max(5000),
  conditionAtDischarge: z.string().trim().min(1, 'Enter the condition at discharge').max(1000),
  medicinesAdvice: optionalText(5000),
  followUpAdvice: optionalText(2000),
});

export type DischargeSummaryFormInput = z.input<typeof dischargeSummaryFormSchema>;
export type DischargeSummaryFormValues = z.output<typeof dischargeSummaryFormSchema>;

// Clearance: with a balance still unpaid, the person clearing the patient must say why. The
// balance rides along in the form so the rule lives here; only the reason is sent.
export const dischargeFormSchema = z
  .object({
    balanceDueMinor: z.number().int().min(0),
    unpaidReason: z.string().trim().max(500, 'Keep the reason under 500 characters'),
  })
  .refine((form) => form.balanceDueMinor <= 0 || form.unpaidReason.length > 0, {
    message: 'Give the reason for clearing the patient with a balance unpaid',
    path: ['unpaidReason'],
  })
  .transform((form) => ({ unpaidReason: form.balanceDueMinor > 0 ? form.unpaidReason : null }));

export type DischargeFormInput = z.input<typeof dischargeFormSchema>;
export type DischargeFormValues = z.output<typeof dischargeFormSchema>;
