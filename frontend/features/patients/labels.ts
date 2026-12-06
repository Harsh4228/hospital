import type { AllergyKind, AllergySeverity, BloodGroup, DocumentKind, Gender, IdProofType, PatientCategory } from "./types";

export const CATEGORY_LABELS: Record<PatientCategory, string> = {
  GENERAL: "General",
  VIP: "VIP",
  STAFF: "Staff",
  CORPORATE: "Corporate",
  PMJAY: "PM-JAY (Ayushman Bharat)",
  CGHS: "CGHS",
  ECHS: "ECHS",
  OTHER_SCHEME: "Other government scheme",
};

// The short payer tag on the patient banner; general patients have none.
export function categoryTag(p: { category: PatientCategory; corporateName: string | null }) {
  if (p.category === "GENERAL") return null;
  if (p.category === "CORPORATE") return p.corporateName ? `Corporate: ${p.corporateName}` : "Corporate";
  if (p.category === "PMJAY") return "PM-JAY";
  return CATEGORY_LABELS[p.category];
}

export const GENDER_LABELS: Record<Gender, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other", UNKNOWN: "Not known yet" };

export const ALLERGY_KIND_LABELS: Record<AllergyKind, string> = { DRUG: "Drug", FOOD: "Food", OTHER: "Other" };

export const BLOOD_GROUP_LABELS: Record<BloodGroup, string> = {
  A_POS: "A+",
  A_NEG: "A−",
  B_POS: "B+",
  B_NEG: "B−",
  AB_POS: "AB+",
  AB_NEG: "AB−",
  O_POS: "O+",
  O_NEG: "O−",
};

export const ID_PROOF_LABELS: Record<IdProofType, string> = {
  AADHAAR: "Aadhaar",
  PAN: "PAN card",
  VOTER_ID: "Voter ID",
  PASSPORT: "Passport",
  DRIVING_LICENCE: "Driving licence",
  ABHA: "ABHA number",
  OTHER: "Other",
};

export const SEVERITY_LABELS: Record<AllergySeverity, string> = { MILD: "Mild", MODERATE: "Moderate", SEVERE: "Severe" };

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  PREVIOUS_REPORT: "Previous report",
  SCAN: "Scan or X-ray",
  CONSENT_FORM: "Consent form",
  ID_PROOF: "ID proof copy",
  INSURANCE_CARD: "Insurance card",
  OTHER: "Other",
};
