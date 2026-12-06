import { describe, expect, it } from "vitest";
import { checklistSchema, requestSchema, requestToBody } from "./housekeeping-schemas";

const base = { where: "bed" as const, bedId: "bed-1", area: "", cleaningType: "DISCHARGE" as const, priority: "URGENT" as const, note: " " };

describe("housekeeping schemas", () => {
  it("sends a bed request without an area", () => {
    expect(requestToBody(requestSchema.parse(base))).toEqual({ bedId: "bed-1", area: null, cleaningType: "DISCHARGE", priority: "URGENT", note: null });
  });

  it("sends an area request without a bed", () => {
    const v = requestSchema.parse({ ...base, where: "area", area: " OPD corridor " });
    expect(requestToBody(v)).toMatchObject({ bedId: null, area: "OPD corridor" });
  });

  it("needs the bed or the area chosen", () => {
    expect(requestSchema.safeParse({ ...base, bedId: "" }).success).toBe(false);
    expect(requestSchema.safeParse({ ...base, where: "area", area: "" }).success).toBe(false);
  });

  it("reads a checklist one item per line", () => {
    expect(checklistSchema.parse({ items: "Mop floor\n\n  Empty bins \n" }).items).toEqual(["Mop floor", "Empty bins"]);
    expect(checklistSchema.safeParse({ items: "\n " }).success).toBe(false);
  });
});
