// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the Diet schemas from backend/wave6-snippets/diet.md in openapi.yaml and `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { AdmissionDiet, DietOrder, DietServing, DietType, KitchenList } from "./types";

export const contract: [
  SameFields<DietType, ApiSchema<"DietType">>,
  SameFields<DietOrder, ApiSchema<"DietOrder">>,
  SameFields<AdmissionDiet, ApiSchema<"AdmissionDiet">>,
  SameFields<DietServing, ApiSchema<"DietServing">>,
  SameFields<KitchenList, ApiSchema<"KitchenList">>,
] = [true, true, true, true, true];
