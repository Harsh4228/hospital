// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { Allergy, Consent, DuplicatePair, HistoryEntry, Patient, PatientDocument, PatientSummary, Vitals, VitalsFlags } from "./types";

export const contract: [
  SameFields<DuplicatePair, ApiSchema<"DuplicatePair">>,
  SameFields<PatientSummary, ApiSchema<"PatientSummary">>,
  SameFields<Patient, ApiSchema<"Patient">>,
  SameFields<Allergy, ApiSchema<"Allergy">>,
  SameFields<HistoryEntry, ApiSchema<"HistoryEntry">>,
  SameFields<Vitals, ApiSchema<"Vitals">>,
  SameFields<VitalsFlags, ApiSchema<"VitalsFlags">>,
  SameFields<PatientDocument, ApiSchema<"PatientDocument">>,
  SameFields<Consent, ApiSchema<"Consent">>,
] = [true, true, true, true, true, true, true, true, true];
