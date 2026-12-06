import { describe, expect, it } from "vitest";
import { applyLeaveSchema, credentialSchema, leaveTypeSchema, runSchema, runToBody, shiftSchema, structureSchema, structureToBody } from "./hr-schemas";

describe("hr schemas", () => {
  it("accepts a night shift and refuses a zero-length one", () => {
    expect(shiftSchema.safeParse({ name: "Night", startTime: "20:00", endTime: "08:00" }).success).toBe(true);
    expect(shiftSchema.safeParse({ name: "Odd", startTime: "08:00", endTime: "08:00" }).success).toBe(false);
  });

  it("a half day must be a single day, and the end not before the start", () => {
    const base = { leaveTypeId: "lt-1", fromDate: "2026-12-10", toDate: "2026-12-11", halfDay: false, reason: "" };
    expect(applyLeaveSchema.parse(base).reason).toBeNull();
    expect(applyLeaveSchema.safeParse({ ...base, halfDay: true }).success).toBe(false);
    expect(applyLeaveSchema.safeParse({ ...base, toDate: "2026-12-09" }).success).toBe(false);
    expect(applyLeaveSchema.safeParse({ ...base, toDate: "2027-01-02" }).success).toBe(false);
  });

  it("upper-cases the leave type code and reads the quota as a number", () => {
    expect(leaveTypeSchema.parse({ code: "cl", name: "Casual", yearlyQuota: "12", isPaid: true })).toEqual({ code: "CL", name: "Casual", yearlyQuota: 12, isPaid: true });
  });

  it("refuses an expiry before the issue date", () => {
    const base = { staffId: "s", kind: "Nursing licence", number: "N1", authority: "Council", issuedOn: "2026-01-01", expiresOn: "2025-01-01" };
    expect(credentialSchema.safeParse(base).success).toBe(false);
    expect(credentialSchema.parse({ ...base, expiresOn: "" }).expiresOn).toBeNull();
  });

  it("turns rupees into paise and percentages into basis points", () => {
    const v = structureSchema.parse({ staffId: "s", basic: "30000", allowances: [{ name: "HRA", amount: "12000.50" }], deductions: [], pfPercent: "12", esiPercent: "0.75" });
    expect(structureToBody(v, 2)).toEqual({ version: 2, basicMinor: 3_000_000, allowances: [{ name: "HRA", amountMinor: 1_200_050 }], deductions: [], pfRateBp: 1200, esiRateBp: 75 });
    expect(structureSchema.safeParse({ ...v, basic: "abc", allowances: [], deductions: [], pfPercent: "", esiPercent: "" }).success).toBe(false);
    expect(structureSchema.safeParse({ staffId: "s", basic: "1", allowances: [], deductions: [], pfPercent: "120", esiPercent: "" }).success).toBe(false);
  });

  it("splits the payroll month", () => {
    expect(runToBody(runSchema.parse({ month: "2026-11" }))).toEqual({ year: 2026, month: 11 });
  });
});
