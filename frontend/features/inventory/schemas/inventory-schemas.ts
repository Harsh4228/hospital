import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import { INVENTORY_CATEGORIES } from "../types";

// Form schemas for the store. Inputs arrive as strings from the form; each schema turns them
// into the body the API expects (numbers, paise, nulls for empty fields).

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

const wholeNumber = (message: string) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, message)
    .transform((value) => Number(value));

const positiveQuantity = wholeNumber("Enter a whole number").refine((n) => n > 0 && n <= 1_000_000, "Enter a quantity above 0");

export const itemSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Enter a short code")
    .max(20, "Use at most 20 characters")
    .regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, - or _ only")
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(1, "Enter the item name").max(120),
  category: z.enum(INVENTORY_CATEGORIES, "Choose a category"),
  unit: z.string().trim().min(1, "Enter how it is counted, for example pack").max(30),
  reorderLevel: wholeNumber("Enter a whole number, or 0 for no alert"),
});
export type ItemFormInput = z.input<typeof itemSchema>;
export type ItemBody = z.output<typeof itemSchema>;

export const supplierSchema = z.object({
  name: z.string().trim().min(1, "Enter the supplier name").max(120),
  contactPerson: optional(120),
  phone: optional(20),
  email: z
    .string()
    .trim()
    .refine((value) => value === "" || z.email().safeParse(value).success, "Enter a valid email address")
    .transform((value) => value || null),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((value) => value === "" || /^\d{2}[A-Z0-9]{13}$/.test(value), "A GSTIN has 15 characters, starting with 2 digits")
    .transform((value) => value || null),
  address: optional(300),
});
export type SupplierFormInput = z.input<typeof supplierSchema>;
export type SupplierBody = z.output<typeof supplierSchema>;

export const purchaseSchema = z.object({
  supplierId: z.string().min(1, "Choose a supplier"),
  supplierInvoiceNumber: optional(40),
  invoiceDate: z
    .string()
    .trim()
    .transform((value) => value || null),
  note: optional(500),
  lines: z
    .array(
      z.object({
        itemId: z.string().min(1, "Choose an item"),
        batchNumber: optional(40),
        expiryDate: z
          .string()
          .trim()
          .transform((value) => value || null),
        quantity: positiveQuantity,
        unitCost: z
          .string()
          .trim()
          .transform((value, ctx) => {
            const minor = parseMoneyToMinor(value);
            if (minor === null) {
              ctx.addIssue({ code: "custom", message: "Enter a price like 45 or 45.50" });
              return z.NEVER;
            }
            return minor;
          }),
      }),
    )
    .min(1, "Add at least one item"),
});
export type PurchaseFormInput = z.input<typeof purchaseSchema>;
export type PurchaseFormValues = z.output<typeof purchaseSchema>;

// What the API takes: unit cost in paise.
export type PurchaseBody = Omit<PurchaseFormValues, "lines"> & {
  lines: (Omit<PurchaseFormValues["lines"][number], "unitCost"> & { unitCostMinor: number })[];
};

export function purchaseFormToBody(values: PurchaseFormValues): PurchaseBody {
  return { ...values, lines: values.lines.map(({ unitCost, ...line }) => ({ ...line, unitCostMinor: unitCost })) };
}

export const indentSchema = z.object({
  departmentId: z.string().min(1, "Choose the department"),
  note: optional(500),
  lines: z
    .array(z.object({ itemId: z.string().min(1, "Choose an item"), quantity: positiveQuantity }))
    .min(1, "Add at least one item")
    .refine((lines) => new Set(lines.map((l) => l.itemId)).size === lines.length, "Each item once: add up the quantity instead"),
});
export type IndentFormInput = z.input<typeof indentSchema>;
export type IndentBody = z.output<typeof indentSchema>;
