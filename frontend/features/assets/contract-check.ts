// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the Assets schemas from backend/wave6-snippets/assets.md in openapi.yaml and
// `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { Asset, Breakdown, Calibration, PmSchedule, PmVisit } from "./types";

export const contract: [
  SameFields<Asset, ApiSchema<"Asset">>,
  SameFields<PmSchedule, ApiSchema<"AssetPmSchedule">>,
  SameFields<PmVisit, ApiSchema<"AssetPmVisit">>,
  SameFields<Breakdown, ApiSchema<"AssetBreakdown">>,
  SameFields<Calibration, ApiSchema<"AssetCalibration">>,
] = [true, true, true, true, true];
