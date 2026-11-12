import { describe, expect, it } from "vitest";
import { dischargeFormSchema, dischargeSummaryFormSchema } from "./ipd-schemas";

describe("dischargeSummaryFormSchema", () => {
  const filled = { finalDiagnosis: "Pneumonia", treatmentGiven: "IV antibiotics", conditionAtDischarge: "Stable", medicinesAdvice: "", followUpAdvice: " " };

  it("needs diagnosis, treatment and condition", () => {
    const result = dischargeSummaryFormSchema.safeParse({ ...filled, finalDiagnosis: " ", treatmentGiven: "", conditionAtDischarge: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(["finalDiagnosis", "treatmentGiven", "conditionAtDischarge"]);
  });

  it("sends empty advice as null", () => {
    expect(dischargeSummaryFormSchema.parse(filled)).toMatchObject({ medicinesAdvice: null, followUpAdvice: null });
  });
});

describe("dischargeFormSchema", () => {
  it("needs a reason when a balance is unpaid", () => {
    const result = dischargeFormSchema.safeParse({ balanceDueMinor: 150000, unpaidReason: "  " });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["unpaidReason"]);
    expect(dischargeFormSchema.parse({ balanceDueMinor: 150000, unpaidReason: " Insurance claim pending " })).toEqual({ unpaidReason: "Insurance claim pending" });
  });

  it("sends no reason when the bill is paid", () => {
    expect(dischargeFormSchema.parse({ balanceDueMinor: 0, unpaidReason: "typed anyway" })).toEqual({ unpaidReason: null });
  });
});
