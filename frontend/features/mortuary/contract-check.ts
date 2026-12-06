// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the Mortuary schemas from backend/wave6-snippets/mortuary.md in openapi.yaml and
// `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { MortuaryCase, MortuaryCertificate, MortuaryChamber, MortuaryRelease } from "./types";

export const contract: [
  SameFields<MortuaryChamber, ApiSchema<"MortuaryChamber">>,
  SameFields<MortuaryCase, ApiSchema<"MortuaryCase">>,
  SameFields<MortuaryRelease, ApiSchema<"MortuaryRelease">>,
  SameFields<MortuaryCertificate, ApiSchema<"MortuaryCertificate">>,
] = [true, true, true, true];
