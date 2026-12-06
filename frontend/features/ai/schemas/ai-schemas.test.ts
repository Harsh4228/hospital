import { describe, expect, it } from "vitest";
import { consultNoteSchema, usageRangeSchema, usageRangeToQuery } from "./ai-schemas";

describe("ai schemas", () => {
  it("needs a note of at least a line", () => {
    expect(consultNoteSchema.safeParse({ text: "  short " }).success).toBe(false);
    expect(consultNoteSchema.parse({ text: "  Fever for three days, cough  " })).toEqual({ text: "Fever for three days, cough" });
  });

  it("checks the usage range and drops blank dates", () => {
    expect(usageRangeSchema.safeParse({ from: "2026-12-07", to: "2026-12-01" }).success).toBe(false);
    const v = usageRangeSchema.parse({ from: "2026-12-01", to: "" });
    expect(usageRangeToQuery(v)).toEqual({ from: "2026-12-01", to: undefined });
  });
});
