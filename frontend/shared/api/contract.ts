// Compile-time checks that a feature's hand-written response types still have the same fields
// as backend/openapi.yaml. shared/api/openapi.d.ts is generated from it (`npm run gen:api`); a
// renamed, added or dropped field then fails `tsc` in the feature's contract-check.ts.
import type { components } from "./openapi";

export type ApiSchema<Name extends keyof components["schemas"]> = components["schemas"][Name];

// `true` when both have exactly the same field names. Otherwise a type naming the differences,
// which `true` cannot be assigned to, so the error message lists them.
export type SameFields<Ours, Api> = [Exclude<keyof Ours, keyof Api>, Exclude<keyof Api, keyof Ours>] extends [never, never]
  ? true
  : { onlyInFrontendType: Exclude<keyof Ours, keyof Api>; onlyInOpenApi: Exclude<keyof Api, keyof Ours> };
