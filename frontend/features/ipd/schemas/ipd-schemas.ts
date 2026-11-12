import { z } from 'zod';
import { parseMoneyToMinor } from '@/shared/lib/format';

export const DEPOSIT_MODES = ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER'] as const;

// The admit form: the patient comes from the picker, the doctor is a login (a user id), and an
// optional advance deposit typed in rupees is sent as paise with its mode.
export const admitFormSchema = z
  .object({
    patientId: z.string().min(1, 'Choose the patient'),
    admittingDoctorId: z.string().min(1, 'Choose the admitting doctor'),
    bedId: z.string().min(1, 'Choose a free bed'),
    reason: z.string().trim().min(1, 'Give the reason for admission').max(500),
    source: z.enum(['DIRECT', 'OPD', 'EMERGENCY', 'TRANSFER']),
    deposit: z
      .string()
      .trim()
      .transform((value, ctx) => {
        if (value === '') return 0;
        const minor = parseMoneyToMinor(value);
        if (minor === null) {
          ctx.addIssue({ code: 'custom', message: 'Enter an amount like 5000 or 5000.50' });
          return z.NEVER;
        }
        return minor;
      }),
    depositMode: z.enum(DEPOSIT_MODES),
  })
  .transform(({ deposit, depositMode, ...rest }) =>
    deposit > 0 ? { ...rest, depositMinor: deposit, depositMode } : { ...rest, depositMinor: undefined, depositMode: undefined },
  );

export type AdmitFormInput = z.input<typeof admitFormSchema>;
export type AdmitFormValues = z.output<typeof admitFormSchema>;

// Why a note is entered in error, or a medicine is stopped. The record stays; the reason is kept.
export const reasonSchema = z.object({ reason: z.string().trim().min(1, 'Give the reason').max(500, 'Keep the reason under 500 characters') });

export type ReasonValues = z.output<typeof reasonSchema>;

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
