import { describe, expect, it } from "vitest";
import {
  addStockSchema,
  addStockToBody,
  countStockSchema,
  itemSchema,
  locationSchema,
  purchaseFormToBody,
  purchaseSchema,
  removeStockSchema,
  supplierSchema,
} from "./inventory-schemas";

// The first error message for each field, keyed by path.
function errors(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  return Object.fromEntries((result.error?.issues ?? []).reverse().map((i) => [i.path.join("."), i.message]));
}

const emptySupplier = {
  name: "MedSupply Traders",
  contactPerson: "",
  phone: "",
  email: "",
  gstin: "",
  address: "",
  city: "",
  state: "",
  postalCode: "",
  paymentTermsDays: "",
  leadTimeDays: "",
  notes: "",
};

describe("itemSchema", () => {
  const base = { code: "gauze-10", name: " Gauze swab ", category: "CONSUMABLE", unit: "pack", reorderLevel: "20", reorderQuantity: "0", locationId: "", preferredSupplierId: "" };

  it("turns the form into the API body", () => {
    expect(itemSchema.parse(base)).toEqual({
      code: "GAUZE-10",
      name: "Gauze swab",
      category: "CONSUMABLE",
      unit: "pack",
      reorderLevel: 20,
      reorderQuantity: 0,
      locationId: null,
      preferredSupplierId: null,
    });
  });

  it("explains what is wrong in plain words", () => {
    const result = itemSchema.safeParse({ ...base, code: "gauze 10", category: "", reorderLevel: "2.5" });
    expect(errors(result)).toMatchObject({
      code: "Use letters, numbers, - or _ only",
      category: "Choose a category",
      reorderLevel: "Enter a whole number, or 0 for no alert",
    });
  });
});

describe("supplierSchema", () => {
  it("sends empty fields as null", () => {
    const body = supplierSchema.parse(emptySupplier);
    expect(body).toMatchObject({ name: "MedSupply Traders", email: null, gstin: null, city: null, paymentTermsDays: null, leadTimeDays: null });
  });

  it("reads payment terms and lead time as days, up to a year", () => {
    expect(supplierSchema.parse({ ...emptySupplier, paymentTermsDays: " 30 ", leadTimeDays: "0" })).toMatchObject({ paymentTermsDays: 30, leadTimeDays: 0 });
    for (const days of ["366", "-1", "2.5", "a week"]) {
      expect(errors(supplierSchema.safeParse({ ...emptySupplier, paymentTermsDays: days }))).toMatchObject({ paymentTermsDays: "Enter a number of days, up to 365" });
    }
  });

  it("checks the GSTIN shape and upper-cases it", () => {
    expect(supplierSchema.parse({ ...emptySupplier, gstin: "27aapfu0939f1zv" }).gstin).toBe("27AAPFU0939F1ZV");
    expect(errors(supplierSchema.safeParse({ ...emptySupplier, gstin: "AAPFU0939F" }))).toHaveProperty("gstin");
    expect(errors(supplierSchema.safeParse({ ...emptySupplier, email: "not-an-email" }))).toHaveProperty("email");
  });
});

describe("purchaseSchema", () => {
  const line = { itemId: "item-1", batchNumber: "", expiryDate: "", quantity: "10", unitCost: "12.50", locationId: "" };

  it("sends unit costs in paise", () => {
    const values = purchaseSchema.parse({ supplierId: "sup-1", supplierInvoiceNumber: "", invoiceDate: "", note: "", lines: [line] });
    expect(purchaseFormToBody(values).lines).toEqual([{ itemId: "item-1", purchaseOrderLineId: null, batchNumber: null, expiryDate: null, quantity: 10, unitCostMinor: 1250, locationId: null }]);
    expect(purchaseFormToBody(values).purchaseOrderId).toBeNull();
  });

  it("needs a supplier, a quantity above 0 and a price on each line", () => {
    const result = purchaseSchema.safeParse({ supplierId: "", supplierInvoiceNumber: "", invoiceDate: "", note: "", lines: [{ ...line, quantity: "0", unitCost: "" }] });
    expect(errors(result)).toMatchObject({
      supplierId: "Choose a supplier",
      "lines.0.quantity": "Enter a quantity above 0",
      "lines.0.unitCost": "Enter a price like 45 or 45.50",
    });
  });
});

describe("locationSchema", () => {
  it("upper-cases the code", () => {
    expect(locationSchema.parse({ code: "main-r1", name: "Main store, rack 1", description: "" })).toEqual({ code: "MAIN-R1", name: "Main store, rack 1", description: null });
  });
});

describe("stock adjustment schemas", () => {
  it("adds stock with an optional unit cost, in paise", () => {
    const values = addStockSchema.parse({ reason: "OPENING_STOCK", quantity: "25", batchNumber: "GZ-1", expiryDate: "2027-03-31", unitCost: "", locationId: "loc-1", note: "" });
    expect(addStockToBody(values)).toEqual({
      kind: "ADD",
      reason: "OPENING_STOCK",
      quantity: 25,
      batchNumber: "GZ-1",
      expiryDate: "2027-03-31",
      unitCostMinor: 0,
      locationId: "loc-1",
      note: null,
    });
    expect(addStockToBody(addStockSchema.parse({ reason: "FOUND", quantity: "1", batchNumber: "", expiryDate: "", unitCost: "45.5", locationId: "", note: "" }))).toMatchObject({ unitCostMinor: 4550 });
  });

  it("only offers the reasons that fit each direction", () => {
    expect(errors(addStockSchema.safeParse({ reason: "DAMAGED", quantity: "1", batchNumber: "", expiryDate: "", unitCost: "", locationId: "", note: "" }))).toMatchObject({ reason: "Choose a reason" });
    expect(errors(removeStockSchema.safeParse({ reason: "FOUND", quantity: "1", batchId: "", note: "" }))).toMatchObject({ reason: "Choose a reason" });
  });

  it("removes a whole quantity above 0, from any batch unless one is chosen", () => {
    expect(removeStockSchema.parse({ reason: "DAMAGED", quantity: "3", batchId: "", note: "Dropped" })).toEqual({ reason: "DAMAGED", quantity: 3, batchId: null, note: "Dropped" });
    expect(errors(removeStockSchema.safeParse({ reason: "LOST", quantity: "0", batchId: "", note: "" }))).toMatchObject({ quantity: "Enter a quantity above 0" });
  });

  it("accepts a count of 0, but not a negative or part count", () => {
    expect(countStockSchema.parse({ countedQuantity: "0", batchId: "batch-1", note: "" })).toEqual({ countedQuantity: 0, batchId: "batch-1", note: null });
    expect(errors(countStockSchema.safeParse({ countedQuantity: "-2", batchId: "", note: "" }))).toMatchObject({ countedQuantity: "Enter what is on the shelf, 0 or more" });
  });
});
