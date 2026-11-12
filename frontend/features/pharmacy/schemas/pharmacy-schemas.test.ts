import { describe, expect, it } from "vitest";
import {
  allergyMatches,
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
    const result = dispenseFormSchema.safeParse({ note: "", allergyOverrideReason: "", items: [{ ...line, medicineId: "med-3" }] });
    expect(errors(result)).toMatchObject({ "items.0.substitutionReason": "Give the reason for giving a different medicine" });
  });

  it("sends only the lines chosen, with the substitution reason and no price", () => {
    const values = dispenseFormSchema.parse({
      note: "",
      allergyOverrideReason: "Doctor confirmed",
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
      items: [{ prescriptionItemId: "item-1", medicineId: "med-3", batchId: "batch-1", quantity: 5, substitutionReason: "Out of stock" }],
    });
  });

  it("needs at least one medicine", () => {
    expect(errors(dispenseFormSchema.safeParse({ note: "", allergyOverrideReason: "", items: [{ ...line, include: false }] }))).toMatchObject({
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
  const line = { medicineId: "med-1", batchId: "batch-1", returnable: 5, quantity: "" };

  it("refuses more than can be returned", () => {
    expect(errors(returnFormSchema.safeParse({ reason: "Not needed", items: [{ ...line, quantity: "6" }] }))).toMatchObject({ "items.0.quantity": "At most 5 can be returned" });
  });

  it("sends only the lines with a quantity, against the sale", () => {
    const values = returnFormSchema.parse({ reason: "Not needed", items: [{ ...line, quantity: "2" }, { ...line, batchId: "batch-2" }] });
    expect(returnFormToBody(values, "sale-1")).toEqual({ saleId: "sale-1", reason: "Not needed", items: [{ medicineId: "med-1", batchId: "batch-1", quantity: 2 }] });
  });
});
