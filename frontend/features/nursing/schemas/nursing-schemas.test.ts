import { describe, expect, it } from "vitest";
import { handoverSchema, instantToLocal, ioEntrySchema, localToInstant, markErrorSchema, toIoEntryBody } from "./nursing-schemas";

const entry = { recordedAt: "2026-12-06T09:30", kind: "INTAKE", route: "ORAL", volumeMl: "250", note: "" } as const;

describe("handoverSchema", () => {
  it("needs a receiver and all four SBAR parts", () => {
    const ok = handoverSchema.safeParse({ receivedById: "u1", situation: "Day 2", background: "No allergy", assessment: "Stable", recommendation: "Watch drain" });
    expect(ok.success).toBe(true);
    const bad = handoverSchema.safeParse({ receivedById: "", situation: "", background: "x", assessment: "Stable", recommendation: "Watch" });
    expect(bad.error?.issues.map((i) => i.path[0])).toEqual(["receivedById", "situation", "background"]);
  });
});

describe("ioEntrySchema", () => {
  it("turns volume into a number and an empty note into null", () => {
    expect(ioEntrySchema.parse(entry)).toMatchObject({ volumeMl: 250, note: null });
  });

  it("rejects a route that does not belong to the kind, and bad volumes", () => {
    const route = ioEntrySchema.safeParse({ ...entry, kind: "OUTPUT", route: "ORAL" });
    expect(route.error?.issues[0]?.path).toEqual(["route"]);
    expect(ioEntrySchema.safeParse({ ...entry, volumeMl: "0" }).success).toBe(false);
    expect(ioEntrySchema.safeParse({ ...entry, volumeMl: "6000" }).success).toBe(false);
    expect(ioEntrySchema.safeParse({ ...entry, volumeMl: "2.5" }).success).toBe(false);
  });

  it("sends the time as a UTC instant from hospital local time", () => {
    const body = toIoEntryBody(ioEntrySchema.parse(entry), "Asia/Kolkata");
    expect(body.recordedAt).toBe("2026-12-06T04:00:00.000Z");
  });
});

describe("local time helpers", () => {
  it("round-trip in the hospital's zone", () => {
    const at = localToInstant("2026-12-07T00:15", "Asia/Kolkata");
    expect(at.toISOString()).toBe("2026-12-06T18:45:00.000Z");
    expect(instantToLocal(at, "Asia/Kolkata")).toBe("2026-12-07T00:15");
  });
});

describe("markErrorSchema", () => {
  it("needs a reason", () => {
    expect(markErrorSchema.safeParse({ reason: " " }).success).toBe(false);
  });
});
