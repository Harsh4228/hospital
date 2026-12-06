import { describe, expect, it } from "vitest";
import { claimSchema, payerSchema, policySchema, policyToBody, preauthDecisionSchema, settleSchema, settleToBody } from "./insurance-schemas";

describe("insurance schemas", () => {
  it("upper-cases a payer code and blanks optional fields", () => {
    const v = payerSchema.parse({ kind: "TPA", name: "Medi Assist", code: "medi-1", contactName: "", phone: "", email: "", isActive: true });
    expect(v).toMatchObject({ code: "MEDI-1", contactName: null, email: null });
    expect(payerSchema.safeParse({ ...v, email: "nope" }).success).toBe(false);
  });

  it("turns a policy form into paise and needs a holder for a dependant", () => {
    const base = { insurerId: "i", tpaId: "", policyNumber: "sh 1234 5678", memberId: "", sumInsured: "500000", validFrom: "2026-01-01", validTo: "2026-12-31", relationship: "SELF" as const, primaryHolderName: "", isActive: true };
    const v = policySchema(false).parse(base);
    expect(v.policyNumber).toBe("SH12345678");
    expect(policyToBody(v)).toMatchObject({ sumInsuredMinor: 50_000_000, tpaId: null, primaryHolderName: null });
    expect(policySchema(false).safeParse({ ...base, relationship: "SPOUSE" }).success).toBe(false);
    expect(policySchema(false).safeParse({ ...base, validTo: "2025-01-01" }).success).toBe(false);
    expect(policySchema(true).safeParse({ ...base, policyNumber: "" }).success).toBe(true);
    expect(policySchema(false).safeParse({ ...base, policyNumber: "" }).success).toBe(false);
  });

  it("needs an amount for a partial approval and a note for a query", () => {
    expect(preauthDecisionSchema.safeParse({ status: "PARTIALLY_APPROVED", approved: "", payerReference: "", note: "" }).success).toBe(false);
    expect(preauthDecisionSchema.safeParse({ status: "QUERY", approved: "", payerReference: "", note: "" }).success).toBe(false);
    expect(preauthDecisionSchema.parse({ status: "APPROVED", approved: "", payerReference: "", note: "" }).approved).toBeNull();
  });

  it("builds a settlement in paise and needs a reason for a disallowance", () => {
    const v = settleSchema.parse({ settled: "85000", tds: "5000", disallowed: "", disallowanceReason: "", settledOn: "2026-12-05", settlementReference: "UTR1" });
    expect(settleToBody(v, 3)).toEqual({ version: 3, settledMinor: 8_500_000, tdsMinor: 500_000, disallowedMinor: 0, disallowanceReason: null, settledOn: "2026-12-05", settlementReference: "UTR1" });
    expect(settleSchema.safeParse({ ...v, settled: "1", disallowed: "100", disallowanceReason: "", settledOn: "2026-12-05", tds: "" }).success).toBe(false);
  });

  it("needs a bill and a positive claim", () => {
    expect(claimSchema.safeParse({ policyId: "p", billId: "", preauthId: "", claimed: "100" }).success).toBe(false);
    expect(claimSchema.parse({ policyId: "p", billId: "b", preauthId: "", claimed: "100.50" })).toEqual({ policyId: "p", billId: "b", preauthId: null, claimed: 10_050 });
  });
});
