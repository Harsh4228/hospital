import { describe, expect, it } from "vitest";
import { ledgerSchema, ledgerToBody, lineTotals, voucherSchema, voucherToBody } from "./accounts-schemas";

const base = { type: "PAYMENT" as const, voucherDate: "2026-12-05", narration: "December rent" };

describe("voucherSchema", () => {
  it("accepts balanced lines and sends paise", () => {
    const parsed = voucherSchema.parse({
      ...base,
      lines: [
        { ledgerId: "rent", debit: "1500.50", credit: "", note: "" },
        { ledgerId: "cash", debit: "", credit: "1500.50", note: "" },
      ],
    });
    expect(voucherToBody(parsed).lines).toEqual([
      { ledgerId: "rent", debitMinor: 150050, creditMinor: 0, note: null },
      { ledgerId: "cash", debitMinor: 0, creditMinor: 150050, note: null },
    ]);
  });

  it("refuses unequal debits and credits", () => {
    const result = voucherSchema.safeParse({
      ...base,
      lines: [
        { ledgerId: "rent", debit: "100", credit: "", note: "" },
        { ledgerId: "cash", debit: "", credit: "90", note: "" },
      ],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toContain("Total debits must equal total credits");
  });

  it("refuses a line with both or neither side", () => {
    const result = voucherSchema.safeParse({
      ...base,
      lines: [
        { ledgerId: "rent", debit: "100", credit: "100", note: "" },
        { ledgerId: "cash", debit: "", credit: "", note: "" },
      ],
    });
    expect(result.error?.issues.filter((i) => i.message === "Enter a debit or a credit, not both")).toHaveLength(2);
  });

  it("totals the lines as typed", () => {
    expect(lineTotals([{ debit: "10.5", credit: "" }, { debit: "", credit: "abc" }])).toEqual({ debitMinor: 1050, creditMinor: 0 });
  });
});

describe("ledgerSchema", () => {
  it("signs a credit opening balance negative", () => {
    const parsed = ledgerSchema.parse({ groupId: "g", code: "rent", name: "Rent", cashOrBank: false, opening: "200", openingSide: "CREDIT" });
    expect(ledgerToBody(parsed)).toEqual({ groupId: "g", code: "RENT", name: "Rent", cashOrBank: false, openingBalanceMinor: -20000 });
  });
});
