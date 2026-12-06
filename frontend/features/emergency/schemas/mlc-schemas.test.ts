import { describe, expect, it } from "vitest";
import { intimationSchema, mlcSchema } from "./mlc-schemas";

describe("mlcSchema", () => {
  it("needs a type and a reason; empty optional fields become null", () => {
    expect(mlcSchema.safeParse({ type: "", reason: "", injuryDescription: "", broughtByName: "", broughtByRelation: "", broughtByPhone: "" }).success).toBe(false);
    const v = mlcSchema.parse({ type: "ASSAULT", reason: "Stab wound", injuryDescription: "", broughtByName: "Ravi", broughtByRelation: "", broughtByPhone: "98765 43210" });
    expect(v).toMatchObject({ type: "ASSAULT", injuryDescription: null, broughtByName: "Ravi", broughtByPhone: "9876543210" });
  });

  it("rejects a phone that is not Indian", () => {
    expect(mlcSchema.safeParse({ type: "FALL", reason: "Fell", injuryDescription: "", broughtByName: "", broughtByRelation: "", broughtByPhone: "12345" }).success).toBe(false);
  });
});

describe("intimationSchema", () => {
  it("sends the time as an instant and refuses a future time", () => {
    const ok = intimationSchema.parse({ policeStation: "Sector 5", officerName: "", officerBadge: "", intimatedAt: "2026-01-01T10:00", mode: "PHONE", referenceNumber: "" });
    expect(ok.intimatedAt).toMatch(/Z$/);
    const future = intimationSchema.safeParse({ policeStation: "Sector 5", officerName: "", officerBadge: "", intimatedAt: "2999-01-01T10:00", mode: "PHONE", referenceNumber: "" });
    expect(future.success).toBe(false);
  });
});
