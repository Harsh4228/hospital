import { describe, expect, it } from "vitest";
import { campaignSchema, complaintSchema, complaintToBody, leadSchema, referralSourceSchema } from "./crm-schemas";

describe("crm schemas", () => {
  it("cleans an enquiry's phone and blanks", () => {
    const v = leadSchema.parse({ fullName: " Ravi ", phone: "+91 98765-43210", source: "PHONE", interest: "", departmentId: "", campaignId: "", referralSourceId: "", ownerId: "", nextFollowUpOn: "", note: "" });
    expect(v).toEqual({ fullName: "Ravi", phone: "9876543210", source: "PHONE", interest: null, departmentId: null, campaignId: null, referralSourceId: null, ownerId: null, nextFollowUpOn: null, note: null });
    expect(leadSchema.safeParse({ ...v, phone: "12345" }).success).toBe(false);
    expect(leadSchema.safeParse({ ...v, phone: "9876543210", source: "" }).success).toBe(false);
  });

  it("refuses a campaign that ends before it starts", () => {
    const base = { name: "Camp", channel: "SMS", audience: "", startsOn: "2026-12-10", endsOn: "" };
    expect(campaignSchema.safeParse(base).success).toBe(true);
    expect(campaignSchema.safeParse({ ...base, endsOn: "2026-12-01" }).success).toBe(false);
  });

  it("keeps an optional phone optional", () => {
    expect(referralSourceSchema.parse({ name: "Dr Mehta", kind: "DOCTOR", phone: "", organisation: "" })).toEqual({ name: "Dr Mehta", kind: "DOCTOR", phone: null, organisation: null });
    expect(referralSourceSchema.safeParse({ name: "Dr Mehta", kind: "DOCTOR", phone: "123", organisation: "" }).success).toBe(false);
  });

  it("builds a complaint body with the patient", () => {
    const v = complaintSchema.parse({ complainantName: "Asha", complainantPhone: "", category: "BILLING", severity: "HIGH", description: "Charged twice", assignedTo: "" });
    expect(complaintToBody(v, "p1")).toEqual({ patientId: "p1", complainantName: "Asha", complainantPhone: null, category: "BILLING", severity: "HIGH", description: "Charged twice", assignedTo: null });
    expect(complaintSchema.safeParse({ ...v, description: "bad" }).success).toBe(false);
  });
});
