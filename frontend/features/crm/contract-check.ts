// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the CRM schemas from backend/wave7-snippets/crm.md in openapi.yaml and `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { CrmCampaign, CrmComplaint, CrmFeedback, CrmLead, CrmReferralReport, CrmReferralSource, CrmTask } from "./types";

export const contract: [
  SameFields<CrmLead, ApiSchema<"CrmLead">>,
  SameFields<CrmTask, ApiSchema<"CrmTask">>,
  SameFields<CrmCampaign, ApiSchema<"CrmCampaign">>,
  SameFields<CrmReferralSource, ApiSchema<"CrmReferralSource">>,
  SameFields<CrmReferralReport, ApiSchema<"CrmReferralReport">>,
  SameFields<CrmComplaint, ApiSchema<"CrmComplaint">>,
  SameFields<CrmFeedback, ApiSchema<"CrmFeedback">>,
] = [true, true, true, true, true, true, true];
