// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { CompleteDetailsBody, NewCaseBody, NoteErrorBody, StatusBody, TriageBody, AdmitBody } from "./schemas/emergency-schemas";
import type { EmergencyCaseDetail, EmergencyCaseSummary, EmergencyNote, NurseTaskPatient, NurseTasks } from "./types";

export const contract: [
  SameFields<EmergencyCaseSummary, ApiSchema<"EmergencyCaseSummary">>,
  SameFields<EmergencyCaseDetail, ApiSchema<"EmergencyCaseDetail">>,
  SameFields<EmergencyNote, ApiSchema<"EmergencyNoteDetail">>,
  SameFields<NurseTasks, ApiSchema<"NurseTasks">>,
  SameFields<NurseTaskPatient, ApiSchema<"NurseTaskPatient">>,
  SameFields<NewCaseBody, ApiSchema<"CreateEmergencyCaseInput">>,
  SameFields<TriageBody, ApiSchema<"UpdateEmergencyTriageInput">>,
  SameFields<NoteErrorBody, ApiSchema<"MarkEmergencyNoteErrorInput">>,
  SameFields<CompleteDetailsBody, ApiSchema<"CompleteEmergencyDetailsInput">>,
  SameFields<StatusBody, ApiSchema<"UpdateEmergencyStatusInput">>,
  SameFields<AdmitBody, ApiSchema<"AdmitEmergencyCaseInput">>,
] = [true, true, true, true, true, true, true, true, true, true, true];
