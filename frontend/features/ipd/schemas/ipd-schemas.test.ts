import { describe, expect, it } from "vitest";
import { admitFormSchema, dischargeFormSchema, dischargeSummaryFormSchema, reasonSchema } from "./ipd-schemas";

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

describe("admitFormSchema", () => {
  const filled = { patientId: "pat-1", admittingDoctorId: "user-1", bedId: "bed-1", reason: " Pneumonia ", source: "DIRECT" as const, deposit: "", depositMode: "CASH" as const };

  it("sends no deposit when none is typed", () => {
    expect(admitFormSchema.parse(filled)).toMatchObject({ reason: "Pneumonia", depositMinor: undefined, depositMode: undefined });
  });

  it("sends a deposit in paise with its mode", () => {
    expect(admitFormSchema.parse({ ...filled, deposit: "5000.50", depositMode: "UPI" })).toMatchObject({ depositMinor: 500050, depositMode: "UPI" });
  });

  it("refuses an amount that is not money", () => {
    const result = admitFormSchema.safeParse({ ...filled, deposit: "5k" });
    expect(result.error?.issues[0]?.path).toEqual(["deposit"]);
  });
});

describe("reasonSchema", () => {
  it("needs a reason", () => {
    expect(reasonSchema.safeParse({ reason: "   " }).success).toBe(false);
    expect(reasonSchema.parse({ reason: " Wrong patient " })).toEqual({ reason: "Wrong patient" });
  });
});
