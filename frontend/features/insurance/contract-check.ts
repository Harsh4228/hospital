// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the Insurance schemas from backend/wave5-snippets/insurance.md in openapi.yaml and
// `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { InsuranceClaim, InsuranceDocument, InsurancePayer, InsurancePolicy, InsurancePreauth } from "./types";

export const contract: [
  SameFields<InsurancePayer, ApiSchema<"InsurancePayer">>,
  SameFields<InsurancePolicy, ApiSchema<"InsurancePolicy">>,
  SameFields<InsuranceDocument, ApiSchema<"InsuranceDocument">>,
  SameFields<InsurancePreauth, ApiSchema<"InsurancePreauth">>,
  SameFields<InsuranceClaim, ApiSchema<"InsuranceClaim">>,
] = [true, true, true, true, true];
