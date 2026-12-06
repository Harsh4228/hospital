import { describe, expect, it } from "vitest";
import {
  allergyMatches,
  cancelIndentSchema,
  indentDispenseSchema,
  indentDispenseToBody,
  indentFormSchema,
  indentFormToBody,
  dispenseFormSchema,
  dispenseFormToBody,
  issuableBatches,
  linePrice,
  medicineFormToBody,
  medicineSchema,
  purchaseFormToBody,
  purchaseSchema,
  purchaseTotalMinor,
  refundPreviewMinor,
  returnFormSchema,
  returnFormToBody,
  saleFormSchema,
  saleFormToBody,
  saleLineSchema,
  supplierCreditSchema,
  supplierCreditToBody,
  supplierReturnSchema,
} from "./pharmacy-schemas";

function errors(result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  return Object.fromEntries((result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]));
}

const medicine = { code: "para500", name: "Paracetamol 500mg", genericName: "", category: "", form: "Tablet", strength: "500 mg", unit: "strip", price: "25.50", taxPercent: "5", reorderLevel: "20" };

describe("medicineSchema", () => {
  it("sends the price in paise, the code in capitals and empty fields as null", () => {
    expect(medicineFormToBody(medicineSchema.parse(medicine))).toEqual({
      code: "PARA500",
      name: "Paracetamol 500mg",
      genericName: null,
      category: null,
      form: "Tablet",
      strength: "500 mg",
      unit: "strip",
      priceMinor: 2550,
      taxPercent: 5,
      reorderLevel: 20,
      schedule: null,
    });
  });

  it("refuses a price that is not money and GST over 100", () => {
    expect(errors(medicineSchema.safeParse({ ...medicine, price: "abc", taxPercent: "120" }))).toMatchObject({
      price: "Enter an amount like 45 or 45.50",
      taxPercent: "Enter 0 to 100",
    });
  });
});

describe("purchaseSchema", () => {
  const line = { medicineId: "med-1", batchNumber: "B1", expiryDate: "2027-08-31", quantity: "10", unitCost: "12", mrp: "" };

  it("sends costs in paise, an empty MRP as 0 and empty fields as null", () => {
    const values = purchaseSchema.parse({ supplierId: "supp-1", supplierInvoiceNumber: "", invoiceDate: "", note: "", lines: [line] });
    expect(purchaseFormToBody(values)).toEqual({
      supplierId: "supp-1",
      supplierInvoiceNumber: null,
      invoiceDate: null,
      note: null,
      lines: [{ medicineId: "med-1", batchNumber: "B1", expiryDate: "2027-08-31", quantity: 10, unitCostMinor: 1200, mrpMinor: 0 }],
    });
  });

  it("needs a supplier, a batch and an expiry date", () => {
    expect(errors(purchaseSchema.safeParse({ supplierId: "", supplierInvoiceNumber: "", invoiceDate: "", note: "", lines: [{ ...line, batchNumber: "", expiryDate: "" }] }))).toMatchObject({
      supplierId: "Choose the supplier",
      "lines.0.batchNumber": "Enter the batch number",
      "lines.0.expiryDate": "Enter the expiry date",
    });
  });

  it("totals what is typed, ignoring half-typed lines", () => {
    expect(purchaseTotalMinor([line, { quantity: "x", unitCost: "5" }])).toBe(12000);
  });
});

describe("pricing and allergy rules", () => {
  it("rounds GST per line, as the API does", () => {
    expect(linePrice(3, 3333, 5)).toEqual({ grossMinor: 9999, taxMinor: 500, totalMinor: 10499 });
  });

  it("matches an allergy in the brand or generic name, ignoring case", () => {
    expect(allergyMatches(["penicillin", "Sulfa"], { name: "Moxikind", genericName: "Amoxicillin (a Penicillin)" })).toEqual(["penicillin"]);
    expect(allergyMatches(["Sulfa"], { name: "Paracetamol" })).toEqual([]);
  });

  it("issues the first batch to expire, never an expired or empty one", () => {
    const batches = [
      { id: "late", quantity: 5, expiryDate: "2028-01-01" },
      { id: "early", quantity: 5, expiryDate: "2027-01-01" },
      { id: "empty", quantity: 0, expiryDate: "2026-12-01" },
      { id: "expired", quantity: 5, expiryDate: "2026-01-01", isExpired: true },
    ];
    expect(issuableBatches(batches).map((b) => b.id)).toEqual(["early", "late"]);
  });

  it("previews the returned share of a line", () => {
    expect(refundPreviewMinor(13125, 5, 2)).toBe(5250);
    expect(refundPreviewMinor(13125, 5, 0)).toBe(0);
  });
});

describe("dispenseFormSchema", () => {
  const line = { include: true, prescriptionItemId: "item-1", prescribedMedicineId: "med-1", medicineId: "med-1", batchId: "batch-1", quantity: "5", substitutionReason: "" };

  it("needs a reason when a different medicine is given", () => {
    const result = dispenseFormSchema.safeParse({ note: "", allergyOverrideReason: "", prescriberName: "", prescriberRegistrationNumber: "", items: [{ ...line, medicineId: "med-3" }] });
    expect(errors(result)).toMatchObject({ "items.0.substitutionReason": "Give the reason for giving a different medicine" });
  });

  it("sends only the lines chosen, with the substitution reason and no price", () => {
    const values = dispenseFormSchema.parse({
      note: "",
      allergyOverrideReason: "Doctor confirmed",
      prescriberName: "",
      prescriberRegistrationNumber: "",
      items: [
        { ...line, medicineId: "med-3", substitutionReason: "Out of stock" },
        { ...line, include: false, prescriptionItemId: "item-2" },
      ],
    });
    expect(dispenseFormToBody(values, { visitId: "visit-1", patientId: "patient-1" })).toEqual({
      visitId: "visit-1",
      patientId: "patient-1",
      note: null,
      allergyOverrideReason: "Doctor confirmed",
      prescriberName: null,
      prescriberRegistrationNumber: null,
      items: [{ prescriptionItemId: "item-1", medicineId: "med-3", batchId: "batch-1", quantity: 5, substitutionReason: "Out of stock" }],
    });
  });

  it("needs at least one medicine", () => {
    expect(errors(dispenseFormSchema.safeParse({ note: "", allergyOverrideReason: "", prescriberName: "", prescriberRegistrationNumber: "", items: [{ ...line, include: false }] }))).toMatchObject({
      items: "Choose at least one medicine to dispense",
    });
  });
});

describe("saleFormSchema", () => {
  it("sends a walk-in sale with a null patient", () => {
    const values = saleFormSchema.parse({ patientId: "", note: "", allergyOverrideReason: "", items: [{ medicineId: "med-1", batchId: "batch-1", quantity: "2" }] });
    expect(saleFormToBody(values)).toEqual({ patientId: null, note: null, allergyOverrideReason: null, items: [{ medicineId: "med-1", batchId: "batch-1", quantity: 2 }] });
  });
});

describe("returnFormSchema", () => {
  const line = { saleLineId: "sl-1", medicineId: "med-1", batchId: "batch-1", returnable: 5, quantity: "" };

  it("refuses more than can be returned", () => {
    expect(errors(returnFormSchema.safeParse({ reason: "Not needed", items: [{ ...line, quantity: "6" }] }))).toMatchObject({ "items.0.quantity": "At most 5 can be returned" });
  });

  it("sends only the lines with a quantity, against the sale", () => {
    const values = returnFormSchema.parse({ reason: "Not needed", items: [{ ...line, quantity: "2" }, { ...line, saleLineId: "sl-2", batchId: "batch-2" }] });
    expect(returnFormToBody(values, "sale-1")).toEqual({ saleId: "sale-1", reason: "Not needed", items: [{ saleLineId: "sl-1", medicineId: "med-1", batchId: "batch-1", quantity: 2 }] });
  });
});

describe("indentFormSchema", () => {
  const line = { medicineId: "med-1", quantity: "10", note: "" };

  it("sends the admission and whole-number quantities, with empty notes as null", () => {
    const values = indentFormSchema.parse({ note: "", lines: [line] });
    expect(indentFormToBody(values, "adm-1")).toEqual({ admissionId: "adm-1", note: null, lines: [{ medicineId: "med-1", quantity: 10, note: null }] });
  });

  it("needs a medicine and a quantity of 1 or more", () => {
    expect(errors(indentFormSchema.safeParse({ note: "", lines: [{ medicineId: "", quantity: "0", note: "" }] }))).toMatchObject({
      "lines.0.medicineId": "Choose a medicine",
      "lines.0.quantity": "Enter 1 to 10000",
    });
  });

  it("asks for each medicine once", () => {
    expect(errors(indentFormSchema.safeParse({ note: "", lines: [line, line] }))).toMatchObject({ lines: "Each medicine once; change its quantity instead" });
  });
});

describe("indentDispenseSchema", () => {
  const line = { indentLineId: "il-1", asked: 10, quantity: "10" };

  it("never gives more than the ward asked for", () => {
    expect(errors(indentDispenseSchema.safeParse({ note: "", allergyOverrideReason: "", lines: [{ ...line, quantity: "11" }] }))).toMatchObject({
      "lines.0.quantity": "At most 10, as the ward asked",
    });
  });

  it("needs at least one medicine to give", () => {
    expect(errors(indentDispenseSchema.safeParse({ note: "", allergyOverrideReason: "", lines: [{ ...line, quantity: "0" }] }))).toMatchObject({
      lines: "Enter how many to give for at least one medicine",
    });
  });

  it("leaves out lines given 0 or nothing, and sends the version loaded", () => {
    const values = indentDispenseSchema.parse({ note: "", allergyOverrideReason: "", lines: [{ ...line, quantity: "4" }, { ...line, indentLineId: "il-2", quantity: "0" }, { ...line, indentLineId: "il-3", quantity: "" }] });
    expect(indentDispenseToBody(values, 3)).toEqual({ version: 3, note: null, allergyOverrideReason: null, items: [{ indentLineId: "il-1", quantity: 4 }] });
  });
});

describe("cancelIndentSchema", () => {
  it("needs a reason", () => {
    expect(errors(cancelIndentSchema.safeParse({ reason: " " }))).toMatchObject({ reason: "Give the reason to withdraw it" });
  });
});

describe("limits the API and its whole-number columns hold", () => {
  const line = { medicineId: "med-1", batchNumber: "B1", expiryDate: "2027-08-31", quantity: "10", unitCost: "12", mrp: "" };
  const purchase = { supplierId: "supp-1", supplierInvoiceNumber: "", invoiceDate: "", note: "", lines: [line] };

  it("refuses an invoice date that is not a date, and money with more than 2 decimals or too large", () => {
    expect(errors(purchaseSchema.safeParse({ ...purchase, invoiceDate: "12/10/2026", lines: [{ ...line, unitCost: "1.555", mrp: "99999999999" }] }))).toMatchObject({
      invoiceDate: "Enter a valid date",
      "lines.0.unitCost": "Enter an amount like 45 or 45.50",
      "lines.0.mrp": "Enter at most ₹10000000.00",
    });
  });

  it("refuses a fractional or huge sale quantity", () => {
    expect(saleLineSchema.safeParse({ medicineId: "m", batchId: "b", quantity: "1.5" }).success).toBe(false);
    expect(saleLineSchema.safeParse({ medicineId: "m", batchId: "b", quantity: "10000001" }).success).toBe(false);
    expect(saleLineSchema.safeParse({ medicineId: "m", batchId: "b", quantity: "3" }).success).toBe(true);
  });

  it("caps an indent at 50 medicines", () => {
    const lines = Array.from({ length: 51 }, (_v, i) => ({ medicineId: `med-${i}`, quantity: "1", note: "" }));
    expect(errors(indentFormSchema.safeParse({ note: "", lines }))).toMatchObject({ lines: "Up to 50 medicines on one indent" });
  });

  it("caps a supplier return at 100 batches", () => {
    const lines = Array.from({ length: 101 }, (_v, i) => ({ batchId: `b-${i}`, available: 5, quantity: "1" }));
    expect(errors(supplierReturnSchema.safeParse({ supplierId: "s", reason: "Expired", note: "", lines }))).toMatchObject({ lines: "Up to 100 batches on one return" });
  });

  it("refuses a supplier credit over the return's value, and sends paise with the version", () => {
    const schema = supplierCreditSchema(5000);
    expect(errors(schema.safeParse({ credit: "50.01", creditNoteNumber: "" }))).toMatchObject({ credit: "Enter at most ₹50.00" });
    expect(supplierCreditToBody(schema.parse({ credit: "50", creditNoteNumber: "CN-1" }), 4)).toEqual({ version: 4, creditAmountMinor: 5000, creditNoteNumber: "CN-1" });
  });
});
