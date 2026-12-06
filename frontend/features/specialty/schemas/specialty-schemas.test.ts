import { describe, expect, it } from "vitest";
import { dialysisSchema, eddFromLmp, isHighBp, planSchema, pregnancySchema, sessionSchema, visitSchema, weightLoss } from "./specialty-schemas";

const visitBase = { visitDate: "2026-12-01", bpSystolic: "", bpDiastolic: "", weightKg: "", fundalHeightCm: "", fetalHeartRate: "", presentation: "", oedema: "", note: "" };
const dialysisBase = {
  sessionDate: "2026-12-06",
  machine: "",
  accessType: "AV_FISTULA",
  preWeightKg: "72.4",
  postWeightKg: "70.1",
  preBpSystolic: "",
  preBpDiastolic: "",
  postBpSystolic: "",
  postBpDiastolic: "",
  ufGoalMl: "",
  ufRemovedMl: "",
  durationMinutes: "240",
  heparinUnits: "",
  complications: "",
  note: "",
};

describe("specialty schemas", () => {
  it("dates the EDD 280 days after the LMP and flags BP of 140/90", () => {
    expect(eddFromLmp("2026-06-01")).toBe("2027-03-08");
    expect(eddFromLmp("")).toBe("");
    expect(isHighBp(140, 70)).toBe(true);
    expect(isHighBp(120, 90)).toBe(true);
    expect(isHighBp(139, 89)).toBe(false);
  });

  it("checks the obstetric counts and turns them into numbers", () => {
    const ok = pregnancySchema.parse({ lmp: "2026-06-01", edd: "", gravida: "2", para: "1", living: "1", abortions: "0", riskFlags: ["ANAEMIA"], note: "" });
    expect(ok).toMatchObject({ edd: null, gravida: 2, para: 1, note: null });
    const bad = pregnancySchema.safeParse({ lmp: "2026-06-01", edd: "", gravida: "1", para: "1", living: "1", abortions: "0", riskFlags: [], note: "" });
    expect(bad.success).toBe(false);
  });

  it("needs both BP numbers on a visit", () => {
    expect(visitSchema.safeParse({ ...visitBase, bpSystolic: "150" }).success).toBe(false);
    expect(visitSchema.parse({ ...visitBase, bpSystolic: "150", bpDiastolic: "95" })).toMatchObject({ bpSystolic: 150, bpDiastolic: 95, presentation: null });
  });

  it("needs the pre weight on dialysis and works out the loss", () => {
    expect(dialysisSchema.safeParse({ ...dialysisBase, preWeightKg: "" }).success).toBe(false);
    const v = dialysisSchema.parse(dialysisBase);
    expect(v).toMatchObject({ preWeightKg: 72.4, postWeightKg: 70.1, durationMinutes: 240, machine: null });
    expect(weightLoss(v.preWeightKg, v.postWeightKg)).toBe(2.3);
  });

  it("keeps pain scores on 0 to 10 and needs planned sessions", () => {
    expect(sessionSchema.safeParse({ sessionDate: "2026-12-06", modalities: "TENS", exercises: "", painBefore: "11", painAfter: "", note: "" }).success).toBe(false);
    expect(planSchema.safeParse({ startDate: "2026-12-01", diagnosis: "Frozen shoulder", goals: "Full range", frequency: "Daily", plannedSessions: "0", note: "" }).success).toBe(false);
  });
});
