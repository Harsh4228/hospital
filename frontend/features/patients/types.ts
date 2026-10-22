// Response types for the patients endpoints. Written to match backend/openapi.yaml.

// UNKNOWN: not known yet, e.g. an unconscious patient brought to emergency.
export const GENDERS = ["MALE", "FEMALE", "OTHER", "UNKNOWN"] as const;
export type Gender = (typeof GENDERS)[number];

export const BLOOD_GROUPS = ["A_POS", "A_NEG", "B_POS", "B_NEG", "AB_POS", "AB_NEG", "O_POS", "O_NEG"] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

export const ID_PROOF_TYPES = ["AADHAAR", "PAN", "VOTER_ID", "PASSPORT", "DRIVING_LICENCE", "ABHA", "OTHER"] as const;
export type IdProofType = (typeof ID_PROOF_TYPES)[number];

export const ALLERGY_SEVERITIES = ["MILD", "MODERATE", "SEVERE"] as const;

// Drug allergies drive prescribing alerts, so they are told apart.
export const ALLERGY_KINDS = ["DRUG", "FOOD", "OTHER"] as const;
export type AllergyKind = (typeof ALLERGY_KINDS)[number];
export type AllergySeverity = (typeof ALLERGY_SEVERITIES)[number];

export const DOCUMENT_KINDS = ["PREVIOUS_REPORT", "SCAN", "CONSENT_FORM", "ID_PROOF", "OTHER"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export interface PatientSummary {
  id: string;
  mrn: string;
  fullName: string;
  gender: Gender;
  dateOfBirth: string;
  dobIsEstimated: boolean;
  phone: string;
  city: string | null;
  createdAt: string;
}

export interface DuplicateCandidate extends PatientSummary {
  reasons: string[];
}

export interface Allergy {
  id: string;
  kind: AllergyKind;
  allergen: string;
  reaction: string | null;
  severity: AllergySeverity;
}

export interface HistoryEntry {
  id: string;
  description: string;
  // ICD-10 code, chronic conditions only.
  icd10Code: string | null;
  year: number | null;
  notes: string | null;
}

// H/L outside the usual range for the patient's age, H!/L! urgent. Judged by the API.
export type VitalsFlag = "H" | "L" | "H!" | "L!" | null;

export interface VitalsFlags {
  // The age band whose ranges were used, e.g. "Child 1–2 years".
  band: string;
  bp: VitalsFlag;
  pulse: VitalsFlag;
  respiratoryRate: VitalsFlag;
  temperatureC: VitalsFlag;
  spo2: VitalsFlag;
}

export interface Vitals {
  id: string;
  flags: VitalsFlags;
  recordedAt: string;
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  respiratoryRate: number | null;
  temperatureC: number | null;
  spo2: number | null;
  weightKg: number | null;
  heightCm: number | null;
  notes: string | null;
  recordedBy: { id: string; name: string | null } | null;
}

export interface Patient {
  id: string;
  // Goes up on every save; edits send it back (409 STALE_RECORD if someone saved first).
  version: number;
  mrn: string;
  firstName: string;
  middleName: string | null;
  lastName: string | null;
  fullName: string;
  gender: Gender;
  dateOfBirth: string;
  dobIsEstimated: boolean;
  phone: string;
  alternatePhone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  idProof: { type: IdProofType; last4: string } | null;
  emergencyContact: { name: string; relation: string | null; phone: string | null } | null;
  bloodGroup: BloodGroup | null;
  noKnownAllergies: boolean;
  allergies: Allergy[];
  conditions: HistoryEntry[];
  surgeries: HistoryEntry[];
  latestVitals: Vitals | null;
  createdAt: string;
  updatedAt: string;
}

export interface PatientDocument {
  id: string;
  patientId: string;
  kind: DocumentKind;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: { id: string; name: string | null } | null;
}

export interface TimelineEvent {
  type: "registered" | "vitals" | "document";
  at: string;
  title: string;
  detail: string | null;
  by: string | null;
}
