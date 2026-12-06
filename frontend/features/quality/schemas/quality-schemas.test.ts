import { describe, expect, it } from "vitest";
import { capaSchema, checklistSchema, incidentSchema, incidentToBody, indicatorSchema, valueSchema, valueToBody } from "./quality-schemas";

describe("quality schemas", () => {
  it("turns an incident form into the API body", () => {
    const v = incidentSchema.parse({ type: "FALL", severity: "MILD", occurredAt: "2026-12-06T09:30", location: " Ward 3 ", description: "Patient slipped in the bathroom", anonymous: true });
    const body = incidentToBody(v, null);
    expect(body).toMatchObject({ location: "Ward 3", anonymous: true, patientId: null, occurredAt: new Date("2026-12-06T09:30").toISOString() });
    expect(incidentSchema.safeParse({ ...v, description: "short" }).success).toBe(false);
    expect(incidentSchema.safeParse({ ...v, type: "" }).success).toBe(false);
  });

  it("needs a due date on a CAPA", () => {
    expect(capaSchema.safeParse({ action: "Grab rails", owner: "Maintenance", dueOn: "" }).success).toBe(false);
    expect(capaSchema.safeParse({ action: "Grab rails", owner: "Maintenance", dueOn: "2026-12-20" }).success).toBe(true);
  });

  it("reads indicator numbers and upper-cases the code", () => {
    const v = indicatorSchema.parse({ code: "hh", name: "Hand hygiene", numeratorDefinition: "Complied", denominatorDefinition: "Observed", multiplier: "100", unit: "%", target: "90.5", direction: "HIGHER_BETTER" });
    expect(v).toMatchObject({ code: "HH", multiplier: 100, target: 90.5 });
    expect(indicatorSchema.safeParse({ ...v, multiplier: "0", target: "x" }).success).toBe(false);
  });

  it("refuses a zero denominator with a numerator, and sends the version on a correction", () => {
    expect(valueSchema.safeParse({ month: "2026-11", numerator: "3", denominator: "0", note: "" }).success).toBe(false);
    const v = valueSchema.parse({ month: "2026-11", numerator: "45", denominator: "50", note: "" });
    expect(valueToBody(v)).toEqual({ month: "2026-11", numerator: 45, denominator: 50, note: null });
    expect(valueToBody(v, 2)).toMatchObject({ version: 2 });
  });

  it("splits checklist items by line", () => {
    expect(checklistSchema.parse({ name: "Hand hygiene audit", description: "", items: "Before contact\n\n After contact \n" }).items).toEqual(["Before contact", "After contact"]);
    expect(checklistSchema.safeParse({ name: "Hand hygiene audit", description: "", items: "  " }).success).toBe(false);
  });
});
