import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import { RETURN_REASONS } from "../po-types";

// Form schemas for purchase orders and vendor returns: strings from the form in, API body out.

const quantity = z
  .string()
  .trim()
  .regex(/^\d+$/, "Enter a whole number")
  .transform((value) => Number(value))
  .refine((n) => n > 0 && n <= 1_000_000, "Enter a quantity above 0");

const rate = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const minor = parseMoneyToMinor(value);
    if (minor === null) {
      ctx.addIssue({ code: "custom", message: "Enter a price like 45 or 45.50" });
      return z.NEVER;
    }
    return minor;
  });

// "18" or "2.5" percent -> basis points (1800, 250).
const taxRate = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === "") return 0;
    if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) > 100) {
      ctx.addIssue({ code: "custom", message: "Enter a tax rate like 12 or 18" });
      return z.NEVER;
    }
    return Math.round(Number(value) * 100);
  });

export const purchaseOrderSchema = z.object({
  supplierId: z.string().min(1, "Choose a supplier"),
  expectedDate: z
    .string()
    .trim()
    .transform((value) => value || null),
  notes: z
    .string()
    .trim()
    .max(1000)
    .transform((value) => value || null),
  lines: z
    .array(z.object({ itemId: z.string().min(1, "Choose an item"), quantity, unitRate: rate, taxRate }))
    .min(1, "Add at least one item")
    .refine((lines) => new Set(lines.map((l) => l.itemId)).size === lines.length, "Each item once: add up the quantity instead"),
});
export type PurchaseOrderFormInput = z.input<typeof purchaseOrderSchema>;
export type PurchaseOrderFormValues = z.output<typeof purchaseOrderSchema>;

export type PurchaseOrderBody = Omit<PurchaseOrderFormValues, "lines"> & {
  lines: { itemId: string; quantity: number; unitRateMinor: number; taxRateBasisPoints: number }[];
};

export function purchaseOrderFormToBody(values: PurchaseOrderFormValues): PurchaseOrderBody {
  return {
    ...values,
    lines: values.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity, unitRateMinor: l.unitRate, taxRateBasisPoints: l.taxRate })),
  };
}

export const rejectSchema = z.object({ reason: z.string().trim().min(1, "Say why the order is rejected").max(500) });

export const vendorReturnSchema = z.object({
  supplierId: z.string().min(1, "Choose a supplier"),
  reason: z.enum(RETURN_REASONS, "Choose a reason"),
  note: z
    .string()
    .trim()
    .max(500)
    .transform((value) => value || null),
  lines: z
    .array(z.object({ batchId: z.string().min(1, "Choose a batch"), quantity }))
    .min(1, "Add at least one batch")
    .refine((lines) => new Set(lines.map((l) => l.batchId)).size === lines.length, "Each batch once: add up the quantity instead"),
});
export type VendorReturnFormInput = z.input<typeof vendorReturnSchema>;
export type VendorReturnBody = z.output<typeof vendorReturnSchema>;
