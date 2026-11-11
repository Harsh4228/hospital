import { describe, expect, it } from "vitest";
import { billFormToBody, billSchema, paymentFormToBody, paymentSchema, previewTotals } from "./billing-schemas";

const consult = { serviceId: "svc-1", name: "Consultation", unitPriceMinor: 50000, taxRateBasisPoints: 0, quantity: "1", discount: "" };
const dressing = { serviceId: "svc-2", name: "Dressing", unitPriceMinor: 20000, taxRateBasisPoints: 1800, quantity: "3", discount: "55.55" };

function errors(result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  return Object.fromEntries((result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]));
}

describe("previewTotals", () => {
  it("works out tax after the discount, rounded per line, as the API does", () => {
    // Dressing: 3 x ₹200 = ₹600, less ₹55.55 = ₹544.45, 18% = ₹98.00
    expect(previewTotals([consult, dressing])).toEqual({ subtotalMinor: 110000, discountMinor: 5555, taxMinor: 9800, totalMinor: 114245 });
  });

  it("ignores half-typed values instead of showing nonsense", () => {
    expect(previewTotals([{ ...dressing, quantity: "", discount: "abc" }])).toEqual({ subtotalMinor: 0, discountMinor: 0, taxMinor: 0, totalMinor: 0 });
    // A discount bigger than the line counts only up to the line.
    expect(previewTotals([{ ...consult, discount: "900" }]).discountMinor).toBe(50000);
  });
});

describe("billSchema", () => {
  it("sends only the service, quantity and discount in paise", () => {
    const values = billSchema.parse({ lines: [consult, dressing], discountReason: "Staff family", note: "" });
    expect(billFormToBody(values)).toEqual({
      items: [
        { serviceId: "svc-1", quantity: 1, discountMinor: 0 },
        { serviceId: "svc-2", quantity: 3, discountMinor: 5555 },
      ],
      discountReason: "Staff family",
      note: null,
    });
  });

  it("carries lineId when a line has no serviceId (like a doctor fee on a draft)", () => {
    const feeLine = { lineId: "line-1", name: "Doctor consultation fee", unitPriceMinor: 50000, taxRateBasisPoints: 0, quantity: "1", discount: "" };
    const values = billSchema.parse({ lines: [feeLine], discountReason: "", note: "" });
    expect(billFormToBody(values)).toEqual({
      items: [{ lineId: "line-1", quantity: 1, discountMinor: 0 }],
      discountReason: null,
      note: null,
    });
  });

  it("needs a service, a reason for any discount, and a discount within the line", () => {
    expect(errors(billSchema.safeParse({ lines: [], discountReason: "", note: "" }))).toMatchObject({ lines: "Add at least one service" });
    expect(errors(billSchema.safeParse({ lines: [dressing], discountReason: "", note: "" }))).toMatchObject({ discountReason: "Give the reason for the discount" });
    expect(errors(billSchema.safeParse({ lines: [{ ...consult, discount: "600" }], discountReason: "x", note: "" }))).toMatchObject({ "lines.0.discount": "More than the line's price" });
    expect(errors(billSchema.safeParse({ lines: [{ ...consult, quantity: "0" }], discountReason: "", note: "" }))).toMatchObject({ "lines.0.quantity": "Enter 1 to 1000" });
  });
});

describe("paymentSchema", () => {
  it("sends the amount in paise with the patient and bill", () => {
    const values = paymentSchema.parse({ kind: "PAYMENT", mode: "UPI", amount: "536", reference: " 4521 ", note: "" });
    expect(paymentFormToBody(values, { patientId: "patient-1", billId: "bill-1" })).toEqual({
      patientId: "patient-1",
      billId: "bill-1",
      kind: "PAYMENT",
      mode: "UPI",
      amountMinor: 53600,
      reference: "4521",
      note: null,
    });
  });

  it("refuses an empty or zero amount", () => {
    expect(errors(paymentSchema.safeParse({ kind: "DEPOSIT", mode: "CASH", amount: "", reference: "", note: "" }))).toHaveProperty("amount");
    expect(errors(paymentSchema.safeParse({ kind: "DEPOSIT", mode: "CASH", amount: "0", reference: "", note: "" }))).toMatchObject({ amount: "Enter an amount above 0" });
  });
});
