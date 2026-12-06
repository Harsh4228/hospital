import { describe, expect, it } from "vitest";
import { bookingSchema, notesSchema } from "./ot-schemas";

const booking = { theatreId: "t1", surgeonId: "s1", anaesthetistId: "", procedureName: "Appendicectomy", anaesthesiaType: "GENERAL", priority: "ELECTIVE", plannedStart: "2026-12-07T09:00", plannedMinutes: "90" } as const;

describe("bookingSchema", () => {
  it("sends minutes as a number and the start as an instant", () => {
    const v = bookingSchema.parse(booking);
    expect(v.plannedMinutes).toBe(90);
    expect(v.plannedStart).toMatch(/Z$/);
    expect(v.anaesthetistId).toBeNull();
  });

  it("refuses the surgeon as anaesthetist and a too-short slot", () => {
    expect(bookingSchema.safeParse({ ...booking, anaesthetistId: "s1" }).success).toBe(false);
    expect(bookingSchema.safeParse({ ...booking, plannedMinutes: "5" }).success).toBe(false);
  });
});

describe("notesSchema", () => {
  const blank = { findings: "", procedureDone: "", implants: "", bloodLossMl: "", complications: "", asaGrade: "", airway: "", anaesthesiaDrugs: "", anaesthesiaStart: "", anaesthesiaEnd: "" };

  it("turns empty fields into null", () => {
    expect(notesSchema.parse({ ...blank, bloodLossMl: "250" })).toMatchObject({ bloodLossMl: 250, findings: null, asaGrade: null });
  });

  it("checks ASA grade and the anaesthesia times", () => {
    expect(notesSchema.safeParse({ ...blank, asaGrade: "7" }).success).toBe(false);
    expect(notesSchema.safeParse({ ...blank, anaesthesiaStart: "2026-12-07T10:00", anaesthesiaEnd: "2026-12-07T09:00" }).success).toBe(false);
  });
});
