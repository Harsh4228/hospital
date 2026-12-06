import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';
import { optionalPhoneSchema, phoneSchema } from '../../common/phone.ts';
import { ID_PROOF_TYPES, idProofProblem } from './id-proof.ts';

// UNKNOWN: not known yet, e.g. an unconscious patient brought to emergency.
export const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'UNKNOWN'] as const;
export const BLOOD_GROUPS = ['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'] as const;
export const ALLERGY_SEVERITIES = ['MILD', 'MODERATE', 'SEVERE'] as const;
export const ALLERGY_KINDS = ['DRUG', 'FOOD', 'OTHER'] as const;
export const DOCUMENT_KINDS = ['PREVIOUS_REPORT', 'SCAN', 'CONSENT_FORM', 'ID_PROOF', 'INSURANCE_CARD', 'OTHER'] as const;
export const PATIENT_CATEGORIES = ['GENERAL', 'VIP', 'STAFF', 'CORPORATE', 'PMJAY', 'CGHS', 'ECHS', 'OTHER_SCHEME'] as const;
export type PatientCategory = (typeof PATIENT_CATEGORIES)[number];
// Scheme patients are identified by their beneficiary card.
export const SCHEME_CATEGORIES: readonly PatientCategory[] = ['PMJAY', 'CGHS', 'ECHS', 'OTHER_SCHEME'];

// ABHA number: 14 digits, often written 12-3456-7890-1234. ABHA address: name@abdm (or @sbx in the sandbox).
export const abhaNumberSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^\d{14}$/, 'ABHA number is 14 digits'))
  .nullish()
  .or(z.literal(''))
  .transform((v) => v || null);
export const abhaAddressSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.string().regex(/^[a-z0-9][a-z0-9._]{2,31}@(abdm|sbx)$/, 'ABHA address looks like name@abdm'))
  .nullish()
  .or(z.literal(''))
  .transform((v) => v || null);

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

// "YYYY-MM-DD", a real date, not in the future, not before 1900.
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value), 'Enter a real date')
  .refine((value) => value >= '1900-01-01', 'Date is too far in the past')
  .refine((value) => new Date(`${value}T00:00:00Z`) <= new Date(), 'Date cannot be in the future');

const idProof = z
  .object({ type: z.enum(ID_PROOF_TYPES), number: z.string().trim().min(1).max(40) })
  .superRefine((value, ctx) => {
    const problem = idProofProblem(value.type, value.number);
    if (problem) ctx.addIssue({ code: 'custom', path: ['number'], message: problem });
  });

const emergencyContact = z.object({
  name: z.string().trim().min(1).max(120),
  relation: text(40),
  phone: phoneSchema,
});

const demographics = {
  firstName: z.string().trim().min(1, 'Enter the first name').max(60),
  middleName: text(60),
  lastName: text(60),
  gender: z.enum(GENDERS),
  phone: phoneSchema,
  alternatePhone: optionalPhoneSchema,
  email: z
    .email()
    .max(160)
    .nullish()
    .transform((value) => value || null),
  addressLine1: text(160),
  addressLine2: text(160),
  city: text(80),
  state: text(80),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'PIN code is 6 digits')
    .nullish()
    .or(z.literal(''))
    .transform((value) => value || null),
  idProof: idProof.nullish().transform((value) => value ?? null),
  emergencyContact: emergencyContact.nullish().transform((value) => value ?? null),
  category: z.enum(PATIENT_CATEGORIES).default('GENERAL'),
  categoryCardNumber: text(40),
  corporateName: text(120),
  abhaNumber: abhaNumberSchema,
  abhaAddress: abhaAddressSchema,
  insurerName: text(120),
  insurancePolicyNumber: text(60),
  insuranceValidUntil: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
    .nullish()
    .or(z.literal(''))
    .transform((v) => v || null),
};

// Corporate patients need the employer; scheme patients their card number.
function checkCategory(
  v: { category?: PatientCategory; categoryCardNumber?: string | null; corporateName?: string | null },
  ctx: z.RefinementCtx,
) {
  if (v.category === undefined) return;
  if (SCHEME_CATEGORIES.includes(v.category) && !v.categoryCardNumber) {
    ctx.addIssue({ code: 'custom', path: ['categoryCardNumber'], message: 'Enter the scheme card number' });
  }
  if (v.category === 'CORPORATE' && !v.corporateName) {
    ctx.addIssue({ code: 'custom', path: ['corporateName'], message: 'Enter the company name' });
  }
}

// Either the date of birth, or the age in years when the date is not known.
const birth = {
  dateOfBirth: isoDate.optional(),
  ageYears: z.number().int().min(0).max(130).optional(),
};

export const registerPatientBody = z
  .object({
    ...demographics,
    ...birth,
    // Set after staff have seen the possible duplicates and confirmed this is a new patient.
    confirmNotDuplicate: z.boolean().default(false),
  })
  .refine((v) => (v.dateOfBirth === undefined) !== (v.ageYears === undefined), {
    message: 'Give either the date of birth or the age',
    path: ['dateOfBirth'],
  })
  .superRefine(checkCategory);

export const updatePatientBody = z
  .object({
    firstName: demographics.firstName.optional(),
    middleName: demographics.middleName.optional(),
    lastName: demographics.lastName.optional(),
    gender: demographics.gender.optional(),
    phone: demographics.phone.optional(),
    alternatePhone: demographics.alternatePhone.optional(),
    email: demographics.email.optional(),
    addressLine1: demographics.addressLine1.optional(),
    addressLine2: demographics.addressLine2.optional(),
    city: demographics.city.optional(),
    state: demographics.state.optional(),
    postalCode: demographics.postalCode.optional(),
    idProof: demographics.idProof.optional(),
    emergencyContact: demographics.emergencyContact.optional(),
    category: z.enum(PATIENT_CATEGORIES).optional(),
    categoryCardNumber: demographics.categoryCardNumber.optional(),
    corporateName: demographics.corporateName.optional(),
    abhaNumber: demographics.abhaNumber.optional(),
    abhaAddress: demographics.abhaAddress.optional(),
    insurerName: demographics.insurerName.optional(),
    insurancePolicyNumber: demographics.insurancePolicyNumber.optional(),
    insuranceValidUntil: demographics.insuranceValidUntil.optional(),
    ...birth,
    version,
  })
  .refine((v) => v.dateOfBirth === undefined || v.ageYears === undefined, {
    message: 'Give either the date of birth or the age, not both',
    path: ['dateOfBirth'],
  })
  .superRefine(checkCategory);

export type RegisterPatientInput = z.infer<typeof registerPatientBody>;
export type UpdatePatientInput = z.infer<typeof updatePatientBody>;

export const searchPatientsQuery = paginationQuery.extend({
  sort: sortQuery(['fullName', 'mrn', 'createdAt']),
  category: z.enum(PATIENT_CATEGORIES).optional(),
});
export type SearchPatientsQuery = z.infer<typeof searchPatientsQuery>;

// ---- Merging duplicates ------------------------------------------------------------------------

export const mergePatientsBody = z
  .object({
    keepPatientId: z.uuid(),
    mergePatientId: z.uuid(),
    reason: z.string().trim().min(5, 'Say why these are the same person').max(300),
    // Typed by staff as a last check: the MRN of the record that will be merged away.
    confirmMrn: z.string().trim().min(1, 'Type the MRN being merged'),
    keepVersion: version,
    mergeVersion: version,
  })
  .refine((v) => v.keepPatientId !== v.mergePatientId, { path: ['mergePatientId'], message: 'Choose two different patients' });
export type MergePatientsInput = z.infer<typeof mergePatientsBody>;

export const duplicatesQuery = paginationQuery.pick({ page: true, pageSize: true });

export const patientParams = z.object({ id: z.uuid('Invalid patient id') });

// ---- Medical history -------------------------------------------------------

// ICD-10 codes look like E11 or E11.9 (a letter, two digits, and optional detail after a dot).
const icd10Code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]\d{2}(\.[0-9A-Z]{1,4})?$/, 'An ICD-10 code looks like E11 or E11.9')
  .nullish()
  .or(z.literal(''))
  .transform((value) => value || null);

const historyEntry = z.object({
  id: z.uuid().optional(),
  description: z.string().trim().min(1).max(200),
  // Used for chronic conditions; ignored for surgeries.
  icd10Code,
  year: z.number().int().min(1900).max(new Date().getFullYear()).nullish().transform((v) => v ?? null),
  notes: text(500),
});

export const medicalHistoryBody = z
  .object({
    bloodGroup: z.enum(BLOOD_GROUPS).nullable(),
    noKnownAllergies: z.boolean(),
    allergies: z
      .array(
        z.object({
          id: z.uuid().optional(),
          kind: z.enum(ALLERGY_KINDS).default('OTHER'),
          allergen: z.string().trim().min(1, 'Enter what the patient is allergic to').max(120),
          reaction: text(200),
          severity: z.enum(ALLERGY_SEVERITIES),
        }),
      )
      .max(50),
    conditions: z.array(historyEntry).max(50),
    surgeries: z.array(historyEntry).max(50),
    // The patient record version; demographics and history share it.
    version,
  })
  .refine((v) => !(v.noKnownAllergies && v.allergies.length > 0), {
    message: 'Remove the allergies, or untick "No known allergies"',
    path: ['noKnownAllergies'],
  });

export type MedicalHistoryInput = z.infer<typeof medicalHistoryBody>;

// ---- Vitals ----------------------------------------------------------------

const measure = (min: number, max: number, label: string) =>
  z
    .number()
    .min(min, `${label} must be at least ${min}`)
    .max(max, `${label} must be at most ${max}`)
    .nullish()
    .transform((v) => v ?? null);

export const recordVitalsBody = z
  .object({
    recordedAt: z.coerce
      .date()
      .refine((d) => d.getTime() <= Date.now() + 5 * 60_000, 'Time cannot be in the future')
      .optional(),
    systolic: measure(40, 300, 'Systolic BP').pipe(z.number().int().nullable()),
    diastolic: measure(20, 200, 'Diastolic BP').pipe(z.number().int().nullable()),
    pulse: measure(20, 250, 'Pulse').pipe(z.number().int().nullable()),
    respiratoryRate: measure(4, 80, 'Respiratory rate').pipe(z.number().int().nullable()),
    temperatureC: measure(30, 45, 'Temperature'),
    spo2: measure(50, 100, 'SpO2').pipe(z.number().int().nullable()),
    weightKg: measure(0.3, 400, 'Weight'),
    heightCm: measure(20, 250, 'Height'),
    notes: text(500),
  })
  .refine((v) => (v.systolic === null) === (v.diastolic === null), {
    message: 'Enter both systolic and diastolic BP',
    path: ['systolic'],
  })
  .refine((v) => v.systolic === null || v.diastolic === null || v.diastolic < v.systolic, {
    message: 'Diastolic must be lower than systolic',
    path: ['diastolic'],
  })
  .refine(
    (v) => [v.systolic, v.pulse, v.respiratoryRate, v.temperatureC, v.spo2, v.weightKg, v.heightCm].some((x) => x !== null),
    { message: 'Enter at least one reading', path: ['pulse'] },
  );

export type RecordVitalsInput = z.infer<typeof recordVitalsBody>;

export const vitalsParams = z.object({ id: z.uuid(), vitalsId: z.uuid() });
export const listVitalsQuery = paginationQuery.pick({ page: true, pageSize: true });

// ---- Documents -------------------------------------------------------------

export const uploadDocumentBody = z.object({
  kind: z.enum(DOCUMENT_KINDS),
  title: z.string().trim().min(1, 'Enter a title').max(160),
});

export type UploadDocumentInput = z.infer<typeof uploadDocumentBody>;

export const documentParams = z.object({ id: z.uuid(), documentId: z.uuid() });

// ---- Consents ----------------------------------------------------------------------------------

export const CONSENT_TYPES = ['GENERAL_TREATMENT', 'PROCEDURE', 'ANAESTHESIA', 'BLOOD_TRANSFUSION', 'HIGH_RISK', 'HIV_TEST', 'PHOTO_VIDEO', 'DATA_SHARING', 'OTHER'] as const;
// These say nothing on their own: what procedure, what anaesthesia, what else.
export const CONSENT_TYPES_NEEDING_DETAILS = ['PROCEDURE', 'ANAESTHESIA', 'OTHER'] as const;

const consentText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const recordConsentBody = z
  .object({
    type: z.enum(CONSENT_TYPES),
    details: consentText(500),
    givenBy: z.enum(['PATIENT', 'GUARDIAN']),
    signerName: z.string().trim().min(1, 'Enter who signed').max(120),
    signerRelation: consentText(60),
    witnessName: consentText(120),
    language: consentText(40),
    // A PNG drawn on screen, base64, with or without a data: URL prefix. About 350 KB at most.
    signaturePng: z
      .string()
      .max(500_000)
      .nullish()
      .transform((value) => (value ? value.replace(/^data:image\/png;base64,/, '') : null)),
    documentId: z.uuid().nullish().transform((value) => value ?? null),
  })
  .superRefine((input, ctx) => {
    if ((CONSENT_TYPES_NEEDING_DETAILS as readonly string[]).includes(input.type) && !input.details) {
      ctx.addIssue({ code: 'custom', path: ['details'], message: 'Say what the consent is for' });
    }
    if (input.givenBy === 'GUARDIAN' && !input.signerRelation) {
      ctx.addIssue({ code: 'custom', path: ['signerRelation'], message: 'Say how the guardian is related' });
    }
  });

export const withdrawConsentBody = z.object({ reason: z.string().trim().min(1, 'Give the reason').max(300), version });

export const consentParams = z.object({ id: z.uuid(), consentId: z.uuid() });

export type RecordConsentInput = z.infer<typeof recordConsentBody>;
export type WithdrawConsentInput = z.infer<typeof withdrawConsentBody>;

