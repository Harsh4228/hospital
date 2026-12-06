import { describe, expect, it } from "vitest";
import { donationSchema, donorSchema, reactionToBody, requestSchema, requestToBody } from "./bloodbank-schemas";

describe("blood bank schemas", () => {
  it("cleans a donor's phone and blanks", () => {
    const v = donorSchema.parse({ fullName: " Ravi ", phone: "+91 98765-43210", gender: "", bloodGroup: "B_POS", dateOfBirth: "1990-01-01", lastDonationAt: "" });
    expect(v).toEqual({ fullName: "Ravi", phone: "+919876543210", gender: null, bloodGroup: "B_POS", dateOfBirth: "1990-01-01", lastDonationAt: null });
    expect(donorSchema.safeParse({ ...v, phone: "12345" }).success).toBe(false);
  });

  it("needs a volume for each chosen bag", () => {
    const base = { kind: "WHOLE_BLOOD", volumeMl: "450", hemoglobinGdl: "", weightKg: "", note: "" };
    expect(donationSchema.safeParse({ ...base, components: [{ component: "PRBC", selected: true, volumeMl: "" }] }).success).toBe(false);
    expect(donationSchema.safeParse({ ...base, components: [{ component: "PRBC", selected: true, volumeMl: "280" }] }).success).toBe(true);
  });

  it("refuses a bag outside the API's 10 to 600 ml", () => {
    const base = { kind: "WHOLE_BLOOD", volumeMl: "450", hemoglobinGdl: "", weightKg: "", note: "" };
    expect(donationSchema.safeParse({ ...base, components: [{ component: "CRYO", selected: true, volumeMl: "5" }] }).success).toBe(false);
    expect(donationSchema.safeParse({ ...base, components: [{ component: "PRBC", selected: true, volumeMl: "700" }] }).success).toBe(false);
    expect(donationSchema.safeParse({ ...base, components: [{ component: "CRYO", selected: true, volumeMl: "10" }] }).success).toBe(true);
  });

  it("builds a request body", () => {
    const v = requestSchema.parse({ bloodGroup: "A_POS", component: "FFP", units: "2", urgency: "EMERGENCY", indication: "" });
    expect(requestToBody(v, "p1")).toEqual({ patientId: "p1", bloodGroup: "A_POS", component: "FFP", units: 2, urgency: "EMERGENCY", indication: null, requiredBy: null });
    expect(requestSchema.safeParse({ ...v, units: "0" }).success).toBe(false);
  });

  it("sends the reaction time as ISO", () => {
    const body = reactionToBody({ unitId: "u", reaction: "Fever", severity: "MILD", occurredAt: "2026-12-06T11:00", note: null });
    expect(body.occurredAt).toBe(new Date("2026-12-06T11:00").toISOString());
  });
});
