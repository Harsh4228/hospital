// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the AI schemas from backend/wave7-snippets/ai.md in openapi.yaml and `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { AiRequestLog, AiStatus, AiUsage, ConsultNoteDraft, DischargeSummaryDraft, LabExplanationDraft } from "./types";

export const contract: [
  SameFields<AiStatus, ApiSchema<"AiStatus">>,
  SameFields<DischargeSummaryDraft, ApiSchema<"AiDischargeSummaryDraft">>,
  SameFields<ConsultNoteDraft, ApiSchema<"AiConsultNoteDraft">>,
  SameFields<LabExplanationDraft, ApiSchema<"AiLabExplanationDraft">>,
  SameFields<AiRequestLog, ApiSchema<"AiRequestLog">>,
  SameFields<AiUsage, ApiSchema<"AiUsage">>,
] = [true, true, true, true, true, true];
