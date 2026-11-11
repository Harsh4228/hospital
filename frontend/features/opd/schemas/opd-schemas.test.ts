import { describe, expect, it } from "vitest";
import { consultationFormToBody, consultationSchema } from "./opd-schemas";

function errors(result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  return Object.fromEntries((result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]));
}

describe("consultationSchema", () => {
  const valid = {
    complaints: "Fever and cough for 3 days",
    examination: "Chest clear, temp 100 F",
    diagnosis: "Upper respiratory tract infection",
    advice: "Drink warm fluids, rest",
    followUpDate: "2026-11-15",
    admissionAdvised: false,
    admissionReason: "",
    medicines: [
      { medicine: "Paracetamol", dose: "650 mg", frequency: "1-0-1", duration: "3 days", instructions: "After food" },
    ],
    orders: [
      { serviceId: "svc-1", code: "CBC", name: "Complete Blood Count", category: "LAB_TEST", note: "Routine" },
    ],
  };

  it("parses valid consultation and formats body for API", () => {
    const parsed = consultationSchema.parse(valid);
    const body = consultationFormToBody(parsed, 2);
    expect(body).toEqual({
      complaints: "Fever and cough for 3 days",
      examination: "Chest clear, temp 100 F",
      diagnosis: "Upper respiratory tract infection",
      advice: "Drink warm fluids, rest",
      followUpDate: "2026-11-15",
      admissionAdvised: false,
      admissionReason: null,
      medicines: [
        { medicine: "Paracetamol", dose: "650 mg", frequency: "1-0-1", duration: "3 days", instructions: "After food" },
      ],
      orders: [{ serviceId: "svc-1", note: "Routine" }],
      version: 2,
    });
  });

  it("requires reason when admission is advised", () => {
    const invalid = { ...valid, admissionAdvised: true, admissionReason: "" };
    expect(errors(consultationSchema.safeParse(invalid))).toMatchObject({
      admissionReason: "Give the reason for advising admission",
    });

    const validWithReason = { ...valid, admissionAdvised: true, admissionReason: "Severe dehydration" };
    expect(consultationSchema.safeParse(validWithReason).success).toBe(true);
  });

  it("validates required medicine fields", () => {
    const badMedicine = {
      ...valid,
      medicines: [{ medicine: "", dose: "", frequency: "", duration: "", instructions: "" }],
    };
    const errs = errors(consultationSchema.safeParse(badMedicine));
    expect(errs["medicines.0.medicine"]).toBe("Enter the medicine name");
    expect(errs["medicines.0.dose"]).toBe("Enter the dose (e.g. 500 mg)");
    expect(errs["medicines.0.frequency"]).toBe("Enter how often (e.g. 1-0-1)");
    expect(errs["medicines.0.duration"]).toBe("Enter for how long (e.g. 5 days)");
  });

  it("converts empty strings into null for optional fields", () => {
    const emptyOptionals = {
      complaints: "   ",
      examination: "",
      diagnosis: "",
      advice: "",
      followUpDate: "",
      admissionAdvised: false,
      admissionReason: "",
      medicines: [],
      orders: [],
    };
    const parsed = consultationSchema.parse(emptyOptionals);
    expect(parsed.complaints).toBeNull();
    expect(parsed.examination).toBeNull();
    expect(parsed.diagnosis).toBeNull();
    expect(parsed.advice).toBeNull();
    expect(parsed.followUpDate).toBeNull();
    expect(parsed.admissionReason).toBeNull();
  });
});

