import { describe, expect, it } from "vitest";
import { bookingSchema, bookingToBody, cancelSchema, familySchema, feedbackSchema, feedbackToBody, verifySchema } from "./portal-schemas";

describe("verifySchema", () => {
  it("needs exactly 4 phone digits", () => {
    expect(verifySchema.safeParse({ dateOfBirth: "1984-03-14", phoneLast4: "3210" }).success).toBe(true);
    expect(verifySchema.safeParse({ dateOfBirth: "1984-03-14", phoneLast4: "32" }).success).toBe(false);
  });
});

describe("bookingSchema", () => {
  it("needs a day, doctor and time, and sends an empty reason as null", () => {
    expect(bookingSchema.safeParse({ departmentId: "", date: "", doctorId: "", time: "", reason: "" }).success).toBe(false);
    const values = bookingSchema.parse({ departmentId: "", date: "2026-12-20", doctorId: "doc-1", time: "09:00", reason: " " });
    expect(bookingToBody(values, "fam-1")).toEqual({ patientId: "fam-1", doctorId: "doc-1", date: "2026-12-20", time: "09:00", reason: null });
  });
});

describe("cancelSchema", () => {
  it("needs a short reason", () => {
    expect(cancelSchema.safeParse({ reason: "ok" }).success).toBe(false);
    expect(cancelSchema.safeParse({ reason: "Feeling better" }).success).toBe(true);
  });
});

describe("feedbackSchema", () => {
  it("needs a category and a rating from 1 to 5", () => {
    expect(feedbackSchema.safeParse({ kind: "FEEDBACK", category: "", rating: "4", comment: "" }).success).toBe(false);
    expect(feedbackSchema.safeParse({ kind: "FEEDBACK", category: "DOCTOR", rating: "", comment: "" }).success).toBe(false);
    const values = feedbackSchema.parse({ kind: "COMPLAINT", category: "WAITING_TIME", rating: "2", comment: "" });
    expect(feedbackToBody(values)).toEqual({ patientId: undefined, appointmentId: null, kind: "COMPLAINT", category: "WAITING_TIME", rating: 2, comment: null });
  });
});

describe("familySchema", () => {
  it("needs the MRN, date of birth and relation", () => {
    expect(familySchema.safeParse({ mrn: "", dateOfBirth: "", relation: "" }).success).toBe(false);
    expect(familySchema.safeParse({ mrn: "MRN-2026-000002", dateOfBirth: "2015-06-01", relation: "Son" }).success).toBe(true);
  });
});
