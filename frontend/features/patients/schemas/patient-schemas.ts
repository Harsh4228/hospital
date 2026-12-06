import { z } from "zod";
import { ALLERGY_KINDS, ALLERGY_SEVERITIES, BLOOD_GROUPS, GENDERS, ID_PROOF_TYPES, PATIENT_CATEGORIES, SCHEME_CATEGORIES, type IdProofType, type Patient, type PatientCategory } from "../types";

// ABHA: 14 digits (12-3456-7890-1234) and an address like name@abdm. Same rules as the API.
export const normalizeAbha = (value: string) => value.replace(/[\s-]/g, "");
export const abhaNumberValid = (value: string) => !value.trim() || /^\d{14}$/.test(normalizeAbha(value));
export const abhaAddressValid = (value: string) => !value.trim() || /^[a-z0-9][a-z0-9._]{2,31}@(abdm|sbx)$/.test(value.trim().toLowerCase());

// The same rules the API applies (backend/src/common/phone.ts, modules/patients/id-proof.ts),
// repeated here so mistakes show while typing. The API still checks everything.

function normalizePhone(input: string): string | null {
  let digits = input.replace(/[\s\-().]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.startsWith("0091")) digits = digits.slice(4);
  if (/^[6-9]\d{9}$/.test(digits) || /^0[1-9]\d{9}$/.test(digits)) return digits;
  return null;
}

const PHONE_HINT = "Enter a 10-digit mobile number, or a landline with its STD code";

const ID_FORMATS: Record<IdProofType, { pattern: RegExp; message: string }> = {
  AADHAAR: { pattern: /^[2-9]\d{11}$/, message: "Aadhaar is 12 digits and does not start with 0 or 1" },
  PAN: { pattern: /^[A-Z]{5}\d{4}[A-Z]$/, message: "PAN looks like ABCDE1234F" },
  VOTER_ID: { pattern: /^[A-Z]{3}\d{7}$/, message: "Voter ID looks like ABC1234567" },
  PASSPORT: { pattern: /^[A-Z]\d{7}$/, message: "Passport number looks like A1234567" },
  DRIVING_LICENCE: { pattern: /^[A-Z]{2}\d{2}[A-Z0-9]{9,14}$/, message: "Driving licence looks like MH1420110012345" },
  ABHA: { pattern: /^\d{14}$/, message: "ABHA number is 14 digits" },
  OTHER: { pattern: /^[A-Z0-9/]{4,30}$/, message: "Use 4 to 30 letters or numbers" },
};

const normalizeId = (value: string) => value.toUpperCase().replace(/[\s-]/g, "");

// Verhoeff checksum: Aadhaar's last digit. Same as the API (modules/patients/id-proof.ts).
const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
function verhoeffValid(digits: string) {
  let c = 0;
  [...digits].reverse().forEach((d, i) => {
    c = VERHOEFF_D[c]![VERHOEFF_P[i % 8]![Number(d)]!]!;
  });
  return c === 0;
}

// ---- Patient details (register and edit) -------------------------------------

export const patientDetailsSchema = z
  .object({
    firstName: z.string().trim().min(1, "Enter the first name").max(60),
    middleName: z.string().trim().max(60),
    lastName: z.string().trim().max(60),
    gender: z.enum(GENDERS, "Choose the gender"),
    birthMode: z.enum(["dob", "age"]),
    dateOfBirth: z.string(),
    ageYears: z.string(),
    phone: z.string().refine((v) => normalizePhone(v) !== null, PHONE_HINT),
    alternatePhone: z.string().refine((v) => !v.trim() || normalizePhone(v) !== null, PHONE_HINT),
    email: z.string().trim().max(160, "Keep the email under 160 characters").refine((v) => !v || z.email().safeParse(v).success, "Enter a valid email address"),
    addressLine1: z.string().trim().max(160),
    addressLine2: z.string().trim().max(160),
    city: z.string().trim().max(80),
    state: z.string().trim().max(80),
    postalCode: z.string().trim().refine((v) => !v || /^\d{6}$/.test(v), "PIN code is 6 digits"),
    idProofType: z.enum(ID_PROOF_TYPES).or(z.literal("")),
    idProofNumber: z.string().trim().max(40),
    emergencyName: z.string().trim().max(120),
    emergencyRelation: z.string().trim().max(40),
    emergencyPhone: z.string(),
    category: z.enum(PATIENT_CATEGORIES),
    categoryCardNumber: z.string().trim().max(40),
    corporateName: z.string().trim().max(120),
    abhaNumber: z.string().refine(abhaNumberValid, "ABHA number is 14 digits"),
    abhaAddress: z.string().refine(abhaAddressValid, "ABHA address looks like name@abdm"),
    insurerName: z.string().trim().max(120),
    insurancePolicyNumber: z.string().trim().max(60),
    insuranceValidUntil: z.string(),
  })
  .superRefine((v, ctx) => {
    if (SCHEME_CATEGORIES.includes(v.category) && !v.categoryCardNumber) ctx.addIssue({ code: "custom", path: ["categoryCardNumber"], message: "Enter the scheme card number" });
    if (v.category === "CORPORATE" && !v.corporateName) ctx.addIssue({ code: "custom", path: ["corporateName"], message: "Enter the company name" });
    if ((v.insurancePolicyNumber || v.insuranceValidUntil) && !v.insurerName) ctx.addIssue({ code: "custom", path: ["insurerName"], message: "Enter the insurance company" });
    if (v.birthMode === "dob") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)) ctx.addIssue({ code: "custom", path: ["dateOfBirth"], message: "Enter the date of birth" });
      else if (new Date(`${v.dateOfBirth}T00:00:00`) > new Date()) ctx.addIssue({ code: "custom", path: ["dateOfBirth"], message: "Date of birth cannot be in the future" });
    } else if (!/^\d{1,3}$/.test(v.ageYears) || Number(v.ageYears) > 130) {
      ctx.addIssue({ code: "custom", path: ["ageYears"], message: "Enter the age in years" });
    }
    if (v.idProofType && v.idProofNumber) {
      const format = ID_FORMATS[v.idProofType];
      const number = normalizeId(v.idProofNumber);
      if (!format.pattern.test(number)) ctx.addIssue({ code: "custom", path: ["idProofNumber"], message: format.message });
      else if (v.idProofType === "AADHAAR" && !verhoeffValid(number)) {
        ctx.addIssue({ code: "custom", path: ["idProofNumber"], message: "This Aadhaar number has a typo: its check digit does not match" });
      }
    }
    if (v.idProofNumber && !v.idProofType) ctx.addIssue({ code: "custom", path: ["idProofType"], message: "Choose the type of ID" });
    const anyEmergency = v.emergencyName || v.emergencyRelation || v.emergencyPhone.trim();
    if (anyEmergency) {
      if (!v.emergencyName) ctx.addIssue({ code: "custom", path: ["emergencyName"], message: "Enter the contact's name" });
      if (normalizePhone(v.emergencyPhone) === null) ctx.addIssue({ code: "custom", path: ["emergencyPhone"], message: PHONE_HINT });
    }
  });

export type PatientDetailsForm = z.infer<typeof patientDetailsSchema>;

// The body the API takes for registration and edits.
export interface PatientDetailsValues {
  firstName: string;
  middleName: string | null;
  lastName: string | null;
  gender: (typeof GENDERS)[number];
  dateOfBirth?: string;
  ageYears?: number;
  phone: string;
  alternatePhone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  idProof?: { type: IdProofType; number: string } | null;
  emergencyContact: { name: string; relation: string | null; phone: string } | null;
  category: PatientCategory;
  categoryCardNumber: string | null;
  corporateName: string | null;
  abhaNumber: string | null;
  abhaAddress: string | null;
  insurerName: string | null;
  insurancePolicyNumber: string | null;
  insuranceValidUntil: string | null;
}

export const emptyPatientDetails: PatientDetailsForm = {
  firstName: "",
  middleName: "",
  lastName: "",
  gender: "" as PatientDetailsForm["gender"],
  birthMode: "dob",
  dateOfBirth: "",
  ageYears: "",
  phone: "",
  alternatePhone: "",
  email: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
  idProofType: "",
  idProofNumber: "",
  emergencyName: "",
  emergencyRelation: "",
  emergencyPhone: "",
  category: "GENERAL",
  categoryCardNumber: "",
  corporateName: "",
  abhaNumber: "",
  abhaAddress: "",
  insurerName: "",
  insurancePolicyNumber: "",
  insuranceValidUntil: "",
};

// The stored ID number is never sent to the browser, so editing starts with the number empty:
// left empty, the existing ID proof stays as it is.
export function patientToForm(p: Patient): PatientDetailsForm {
  return {
    firstName: p.firstName,
    middleName: p.middleName ?? "",
    lastName: p.lastName ?? "",
    gender: p.gender,
    birthMode: p.dobIsEstimated ? "age" : "dob",
    dateOfBirth: p.dateOfBirth,
    ageYears: p.dobIsEstimated ? String(new Date().getFullYear() - Number(p.dateOfBirth.slice(0, 4))) : "",
    phone: p.phone,
    alternatePhone: p.alternatePhone ?? "",
    email: p.email ?? "",
    addressLine1: p.addressLine1 ?? "",
    addressLine2: p.addressLine2 ?? "",
    city: p.city ?? "",
    state: p.state ?? "",
    postalCode: p.postalCode ?? "",
    idProofType: p.idProof?.type ?? "",
    idProofNumber: "",
    emergencyName: p.emergencyContact?.name ?? "",
    emergencyRelation: p.emergencyContact?.relation ?? "",
    emergencyPhone: p.emergencyContact?.phone ?? "",
    category: p.category,
    categoryCardNumber: p.categoryCardNumber ?? "",
    corporateName: p.corporateName ?? "",
    abhaNumber: p.abha?.number ?? "",
    abhaAddress: p.abha?.address ?? "",
    insurerName: p.insurance?.insurerName ?? "",
    insurancePolicyNumber: p.insurance?.policyNumber ?? "",
    insuranceValidUntil: p.insurance?.validUntil ?? "",
  };
}

const orNull = (value: string) => value.trim() || null;

export function formToPatientBody(v: PatientDetailsForm, existing?: Patient): PatientDetailsValues {
  const body: PatientDetailsValues = {
    firstName: v.firstName,
    middleName: orNull(v.middleName),
    lastName: orNull(v.lastName),
    gender: v.gender,
    ...(v.birthMode === "dob" ? { dateOfBirth: v.dateOfBirth } : { ageYears: Number(v.ageYears) }),
    phone: v.phone,
    alternatePhone: orNull(v.alternatePhone),
    email: orNull(v.email),
    addressLine1: orNull(v.addressLine1),
    addressLine2: orNull(v.addressLine2),
    city: orNull(v.city),
    state: orNull(v.state),
    postalCode: orNull(v.postalCode),
    emergencyContact: v.emergencyName ? { name: v.emergencyName, relation: orNull(v.emergencyRelation), phone: v.emergencyPhone } : null,
    category: v.category,
    categoryCardNumber: v.category === "GENERAL" || v.category === "VIP" ? null : orNull(v.categoryCardNumber),
    corporateName: v.category === "CORPORATE" ? orNull(v.corporateName) : null,
    abhaNumber: v.abhaNumber.trim() ? normalizeAbha(v.abhaNumber) : null,
    abhaAddress: v.abhaAddress.trim() ? v.abhaAddress.trim().toLowerCase() : null,
    insurerName: orNull(v.insurerName),
    insurancePolicyNumber: orNull(v.insurancePolicyNumber),
    insuranceValidUntil: v.insuranceValidUntil || null,
  };
  if (v.idProofType && v.idProofNumber) body.idProof = { type: v.idProofType, number: v.idProofNumber };
  else if (!v.idProofType) body.idProof = null;
  // A type with no number while editing: keep the stored proof unless its type was changed.
  else if (existing?.idProof && existing.idProof.type !== v.idProofType) body.idProof = undefined;
  // An unchanged estimated age would move the date of birth; leave it alone.
  if (existing?.dobIsEstimated && v.birthMode === "age" && patientToForm(existing).ageYears === v.ageYears) {
    delete body.ageYears;
  }
  return body;
}

// ---- Medical history ---------------------------------------------------------

const historyRow = z.object({
  id: z.string().optional(),
  description: z.string().trim().min(1, "Enter a description").max(200),
  // Same rule as the API: a letter, two digits, optional detail after a dot (E11, E11.9).
  icd10Code: z
    .string()
    .trim()
    .refine((v) => !v || /^[A-Za-z]\d{2}(\.[0-9A-Za-z]{1,4})?$/.test(v), "An ICD-10 code looks like E11 or E11.9"),
  year: z.string().refine((v) => !v || (/^\d{4}$/.test(v) && Number(v) >= 1900 && Number(v) <= new Date().getFullYear()), "Enter a year like 2018"),
  notes: z.string().trim().max(500),
});

export const medicalHistorySchema = z
  .object({
    bloodGroup: z.enum(BLOOD_GROUPS).or(z.literal("")),
    noKnownAllergies: z.boolean(),
    allergies: z.array(
      z.object({
        id: z.string().optional(),
        kind: z.enum(ALLERGY_KINDS),
        allergen: z.string().trim().min(1, "Enter what the patient is allergic to").max(120),
        reaction: z.string().trim().max(200),
        severity: z.enum(ALLERGY_SEVERITIES),
      }),
    ),
    conditions: z.array(historyRow),
    surgeries: z.array(historyRow),
  })
  .refine((v) => !(v.noKnownAllergies && v.allergies.length > 0), {
    path: ["noKnownAllergies"],
    message: 'Remove the allergies, or untick "No known allergies"',
  });

export type MedicalHistoryForm = z.infer<typeof medicalHistorySchema>;

export interface MedicalHistoryValues {
  bloodGroup: (typeof BLOOD_GROUPS)[number] | null;
  noKnownAllergies: boolean;
  allergies: { id?: string; kind: (typeof ALLERGY_KINDS)[number]; allergen: string; reaction: string | null; severity: (typeof ALLERGY_SEVERITIES)[number] }[];
  conditions: { id?: string; description: string; icd10Code: string | null; year: number | null; notes: string | null }[];
  surgeries: { id?: string; description: string; icd10Code: string | null; year: number | null; notes: string | null }[];
}

export function patientToHistoryForm(p: Patient): MedicalHistoryForm {
  const rows = (items: Patient["conditions"]) =>
    items.map((i) => ({ id: i.id, description: i.description, icd10Code: i.icd10Code ?? "", year: i.year ? String(i.year) : "", notes: i.notes ?? "" }));
  return {
    bloodGroup: p.bloodGroup ?? "",
    noKnownAllergies: p.noKnownAllergies,
    allergies: p.allergies.map((a) => ({ id: a.id, kind: a.kind, allergen: a.allergen, reaction: a.reaction ?? "", severity: a.severity })),
    conditions: rows(p.conditions),
    surgeries: rows(p.surgeries),
  };
}

export function historyFormToBody(v: MedicalHistoryForm): MedicalHistoryValues {
  const rows = (items: MedicalHistoryForm["conditions"]) =>
    items.map((i) => ({
      id: i.id,
      description: i.description,
      icd10Code: i.icd10Code.trim() ? i.icd10Code.trim().toUpperCase() : null,
      year: i.year ? Number(i.year) : null,
      notes: orNull(i.notes),
    }));
  return {
    bloodGroup: v.bloodGroup || null,
    noKnownAllergies: v.noKnownAllergies,
    allergies: v.allergies.map((a) => ({ id: a.id, kind: a.kind, allergen: a.allergen, reaction: orNull(a.reaction), severity: a.severity })),
    conditions: rows(v.conditions),
    surgeries: rows(v.surgeries),
  };
}

// ---- Vitals ------------------------------------------------------------------

const reading = (min: number, max: number, label: string, decimals = 0) =>
  z.string().refine((v) => {
    if (!v.trim()) return true;
    const pattern = decimals ? new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`) : /^\d+$/;
    return pattern.test(v.trim()) && Number(v) >= min && Number(v) <= max;
  }, `${label}: ${min} to ${max}${decimals ? "" : ", whole number"}`);

export const vitalsSchema = z
  .object({
    systolic: reading(40, 300, "Systolic"),
    diastolic: reading(20, 200, "Diastolic"),
    pulse: reading(20, 250, "Pulse"),
    respiratoryRate: reading(4, 80, "Respiratory rate"),
    temperatureC: reading(30, 45, "Temperature", 1),
    spo2: reading(50, 100, "SpO2"),
    weightKg: reading(0.3, 400, "Weight", 2),
    heightCm: reading(20, 250, "Height", 1),
    notes: z.string().trim().max(500),
  })
  .refine((v) => !v.systolic === !v.diastolic, { path: ["diastolic"], message: "Enter both BP values" })
  .refine((v) => !v.systolic || !v.diastolic || Number(v.diastolic) < Number(v.systolic), { path: ["diastolic"], message: "Diastolic must be lower than systolic" })
  .refine((v) => [v.systolic, v.pulse, v.respiratoryRate, v.temperatureC, v.spo2, v.weightKg, v.heightCm].some((x) => x.trim()), {
    path: ["pulse"],
    message: "Enter at least one reading",
  });

export type VitalsForm = z.infer<typeof vitalsSchema>;

export interface VitalsValues {
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  respiratoryRate: number | null;
  temperatureC: number | null;
  spo2: number | null;
  weightKg: number | null;
  heightCm: number | null;
  notes: string | null;
}

export const emptyVitals: VitalsForm = { systolic: "", diastolic: "", pulse: "", respiratoryRate: "", temperatureC: "", spo2: "", weightKg: "", heightCm: "", notes: "" };

export function vitalsFormToBody(v: VitalsForm): VitalsValues {
  const n = (s: string) => (s.trim() ? Number(s) : null);
  return {
    systolic: n(v.systolic),
    diastolic: n(v.diastolic),
    pulse: n(v.pulse),
    respiratoryRate: n(v.respiratoryRate),
    temperatureC: n(v.temperatureC),
    spo2: n(v.spo2),
    weightKg: n(v.weightKg),
    heightCm: n(v.heightCm),
    notes: orNull(v.notes),
  };
}
