import { describe, expect, it } from "vitest";
import { admitSchema, completeDetailsSchema, newCaseSchema, newCaseToBody, noteErrorSchema, statusSchema } from "./emergency-schemas";

function errors(result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  return Object.fromEntries((result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]));
}

const blank = { patientId: "", firstName: "", lastName: "", gender: "UNKNOWN" as const, ageYears: "", phone: "", chiefComplaint: "Unconscious", triageLevel: "1", triageNotes: "" };

describe("newCaseSchema", () => {
  it("registers an unconscious patient with only a guessed age", () => {
    expect(newCaseToBody(newCaseSchema.parse({ ...blank, ageYears: "40" }))).toEqual({
      patientId: null,
      newPatient: { firstName: null, lastName: null, gender: "UNKNOWN", ageYears: 40, phone: null },
      chiefComplaint: "Unconscious",
      triageLevel: 1,
      triageNotes: null,
    });
  });

  it("sends only the patient for a registered one", () => {
    expect(newCaseToBody(newCaseSchema.parse({ ...blank, patientId: "patient-1" }))).toMatchObject({ patientId: "patient-1", newPatient: null });
  });

  it("needs an age for a new patient, the reason and the triage level", () => {
    expect(errors(newCaseSchema.safeParse({ ...blank, chiefComplaint: "", triageLevel: "" }))).toMatchObject({
      ageYears: "Enter the age in years, a guess is fine",
      chiefComplaint: "Say why they came, in a few words",
      triageLevel: "Choose the triage level",
    });
  });
});

describe("completeDetailsSchema", () => {
  const details = { firstName: "Ravi", lastName: "", gender: "MALE" as const, dateOfBirth: "", ageYears: "", phone: "" };

  it("takes the date of birth or the age, and neither is required", () => {
    expect(completeDetailsSchema.parse(details)).toMatchObject({ dateOfBirth: undefined, ageYears: undefined });
    expect(completeDetailsSchema.parse({ ...details, dateOfBirth: "1980-04-12" })).toMatchObject({ dateOfBirth: "1980-04-12", ageYears: undefined });
    expect(completeDetailsSchema.parse({ ...details, ageYears: "45" })).toMatchObject({ dateOfBirth: undefined, ageYears: 45 });
    expect(errors(completeDetailsSchema.safeParse({ ...details, dateOfBirth: "1980-04-12", ageYears: "45" }))).toHaveProperty("ageYears");
  });

  it("checks the phone the way the API does", () => {
    expect(errors(completeDetailsSchema.safeParse({ ...details, phone: "12345" }))).toHaveProperty("phone");
    expect(completeDetailsSchema.parse({ ...details, phone: "080 2345 6789" }).phone).toBe("080 2345 6789");
  });
});

describe("statusSchema", () => {
  it("needs a disposition to discharge or transfer, not to start treatment", () => {
    expect(errors(statusSchema.safeParse({ status: "DISCHARGED", disposition: "", dispositionNotes: "" }))).toHaveProperty("disposition");
    expect(statusSchema.safeParse({ status: "IN_TREATMENT", disposition: "", dispositionNotes: "" }).success).toBe(true);
  });
});

describe("other emergency forms", () => {
  it("needs a reason of 3 or more characters to mark a note in error", () => {
    expect(errors(noteErrorSchema.safeParse({ reason: "no" }))).toHaveProperty("reason");
  });

  it("sends an empty department as null when admitting", () => {
    expect(admitSchema.parse({ admittingDoctorId: "u-1", bedId: "b-1", departmentId: "", reason: "Head injury" }).departmentId).toBeNull();
  });
});
