import { describe, expect, it } from "vitest";
import { problem } from "../test-fixtures";
import { problemDefaults, problemSchema, reasonSchema, toProblemBody } from "./emr-schemas";

describe("emr schemas", () => {
  it("cleans blanks and upper-cases the ICD-10 code", () => {
    const v = problemSchema.parse({ title: " Hypertension ", icd10Code: "i10", onsetDate: "", status: "ACTIVE", resolvedDate: "", notes: "" });
    expect(toProblemBody(v)).toEqual({ title: "Hypertension", icd10Code: "I10", onsetDate: null, status: "ACTIVE", resolvedDate: null, notes: null });
  });

  it("needs a resolved date, not before onset, when resolved", () => {
    const base = { title: "Asthma", icd10Code: "", onsetDate: "2024-01-10", status: "RESOLVED", resolvedDate: "", notes: "" };
    expect(problemSchema.safeParse(base).success).toBe(false);
    expect(problemSchema.safeParse({ ...base, resolvedDate: "2023-12-31" }).success).toBe(false);
    expect(problemSchema.safeParse({ ...base, resolvedDate: "2024-02-01" }).success).toBe(true);
  });

  it("drops the resolved date of an active problem", () => {
    const v = problemSchema.parse({ title: "Asthma", icd10Code: "", onsetDate: "", status: "ACTIVE", resolvedDate: "2024-02-01", notes: "" });
    expect(toProblemBody(v).resolvedDate).toBeNull();
  });

  it("fills the form from a problem", () => {
    expect(problemDefaults(problem())).toMatchObject({ title: "Type 2 diabetes", icd10Code: "E11.9", resolvedDate: "" });
  });

  it("needs a reason for entered in error", () => {
    expect(reasonSchema.safeParse({ reason: " " }).success).toBe(false);
    expect(reasonSchema.safeParse({ reason: "Wrong patient" }).success).toBe(true);
  });
});
