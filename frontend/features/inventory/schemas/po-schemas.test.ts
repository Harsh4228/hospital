import { describe, expect, it } from "vitest";
import { purchaseOrderFormToBody, purchaseOrderSchema, rejectSchema, vendorReturnSchema } from "./po-schemas";

function errors(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  return Object.fromEntries((result.error?.issues ?? []).reverse().map((i) => [i.path.join("."), i.message]));
}

const line = { itemId: "item-1", quantity: "10", unitRate: "12.50", taxRate: "18" };

describe("purchaseOrderSchema", () => {
  it("sends the rate in paise and the tax in basis points", () => {
    const values = purchaseOrderSchema.parse({ supplierId: "sup-1", expectedDate: "", notes: "", lines: [line, { ...line, itemId: "item-2", taxRate: "" }] });
    expect(purchaseOrderFormToBody(values)).toEqual({
      supplierId: "sup-1",
      expectedDate: null,
      notes: null,
      lines: [
        { itemId: "item-1", quantity: 10, unitRateMinor: 1250, taxRateBasisPoints: 1800 },
        { itemId: "item-2", quantity: 10, unitRateMinor: 1250, taxRateBasisPoints: 0 },
      ],
    });
  });

  it("explains what is wrong", () => {
    const result = purchaseOrderSchema.safeParse({ supplierId: "", expectedDate: "", notes: "", lines: [{ ...line, quantity: "0", unitRate: "abc", taxRate: "150" }] });
    expect(errors(result)).toMatchObject({
      supplierId: "Choose a supplier",
      "lines.0.quantity": "Enter a quantity above 0",
      "lines.0.unitRate": "Enter a price like 45 or 45.50",
      "lines.0.taxRate": "Enter a tax rate like 12 or 18",
    });
  });

  it("takes each item once", () => {
    expect(errors(purchaseOrderSchema.safeParse({ supplierId: "s", expectedDate: "", notes: "", lines: [line, line] }))).toMatchObject({ lines: "Each item once: add up the quantity instead" });
  });
});

describe("rejectSchema", () => {
  it("needs a reason", () => {
    expect(errors(rejectSchema.safeParse({ reason: "  " }))).toMatchObject({ reason: "Say why the order is rejected" });
  });
});

describe("vendorReturnSchema", () => {
  it("needs a supplier, a reason and whole quantities", () => {
    expect(vendorReturnSchema.parse({ supplierId: "s", reason: "DAMAGED", note: "", lines: [{ batchId: "b1", quantity: "3" }] })).toEqual({
      supplierId: "s",
      reason: "DAMAGED",
      note: null,
      lines: [{ batchId: "b1", quantity: 3 }],
    });
    expect(errors(vendorReturnSchema.safeParse({ supplierId: "", reason: "", note: "", lines: [{ batchId: "", quantity: "1.5" }] }))).toMatchObject({
      supplierId: "Choose a supplier",
      reason: "Choose a reason",
      "lines.0.batchId": "Choose a batch",
      "lines.0.quantity": "Enter a whole number",
    });
  });
});
