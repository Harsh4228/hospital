import { describe, expect, it } from "vitest";
import { icuEntrySchema, recentHours } from "./icu-schemas";

const blank = { recordedAt: "2026-12-06T05:30:00.000Z", heartRate: "", systolic: "", diastolic: "", spo2: "", respRate: "", temperatureC: "", gcs: "", urineMl: "", ventMode: "", fio2: "", peep: "", tidalVolumeMl: "", ventRate: "", note: "" } as const;

describe("icuEntrySchema", () => {
  it("turns empty readings into null and numbers into numbers", () => {
    const v = icuEntrySchema.parse({ ...blank, heartRate: "88", temperatureC: "37.4", ventMode: "SIMV" });
    expect(v).toMatchObject({ heartRate: 88, temperatureC: 37.4, ventMode: "SIMV", spo2: null, note: null });
  });

  it("needs at least one reading", () => {
    expect(icuEntrySchema.safeParse(blank).success).toBe(false);
  });

  it("rejects out-of-range values and diastolic above systolic", () => {
    expect(icuEntrySchema.safeParse({ ...blank, spo2: "120" }).success).toBe(false);
    const bp = icuEntrySchema.safeParse({ ...blank, systolic: "80", diastolic: "90" });
    expect(bp.success).toBe(false);
    expect(bp.error?.issues[0]?.path).toEqual(["diastolic"]);
  });
});

describe("recentHours", () => {
  it("rounds to whole hours in the hospital's zone", () => {
    const hours = recentHours("Asia/Kolkata", new Date("2026-12-06T06:10:00Z"), 3);
    // 11:40 in India -> 11:00, 10:00, 09:00 local = 05:30, 04:30, 03:30 UTC.
    expect(hours.map((h) => h.toISOString())).toEqual(["2026-12-06T05:30:00.000Z", "2026-12-06T04:30:00.000Z", "2026-12-06T03:30:00.000Z"]);
  });
});
