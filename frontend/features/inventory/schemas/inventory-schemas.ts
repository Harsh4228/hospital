import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import { ADD_REASONS, INVENTORY_CATEGORIES, REMOVE_REASONS } from "../types";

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

// A select that may be left empty: "" becomes null.
const optionalChoice = z.string().transform((value) => value || null);

const optionalDays = z
  .string()
  .trim()
  .refine((value) => value === "" || (/^\d+$/.test(value) && Number(value) <= 365), "Enter a number of days, up to 365")
  .transform((value) => (value === "" ? null : Number(value)));

const money = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === "") return 0;
    const minor = parseMoneyToMinor(value);
    if (minor === null) {
      ctx.addIssue({ code: "custom", message: "Enter a price like 45 or 45.50" });
      return z.NEVER;
    }
    return minor;
  });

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
  reorderQuantity: wholeNumber("Enter a whole number, or 0 to let the system suggest"),
  locationId: optionalChoice,
  preferredSupplierId: optionalChoice,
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
  city: optional(80),
  state: optional(80),
  postalCode: optional(12),
  paymentTermsDays: optionalDays,
  leadTimeDays: optionalDays,
  notes: optional(500),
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
  // Set when receiving against an approved purchase order; each line then names its order line.
  purchaseOrderId: optionalChoice.optional().transform((value) => value ?? null),
  lines: z
    .array(
      z.object({
        itemId: z.string().min(1, "Choose an item"),
        purchaseOrderLineId: optionalChoice.optional().transform((value) => value ?? null),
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
        locationId: optionalChoice,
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

export const locationSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Enter a short code")
    .max(20, "Use at most 20 characters")
    .regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, - or _ only")
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(1, "Enter the location name").max(120),
  description: optional(200),
});
export type LocationFormInput = z.input<typeof locationSchema>;
export type LocationBody = z.output<typeof locationSchema>;

// ---- Stock adjustments: one form per kind, each turned into the API's body ----

export const addStockSchema = z.object({
  reason: z.enum(ADD_REASONS, "Choose a reason"),
  quantity: positiveQuantity,
  batchNumber: optional(40),
  expiryDate: z
    .string()
    .trim()
    .transform((value) => value || null),
  unitCost: money,
  locationId: optionalChoice,
  note: optional(500),
});
export type AddStockInput = z.input<typeof addStockSchema>;

export const removeStockSchema = z.object({
  reason: z.enum(REMOVE_REASONS, "Choose a reason"),
  quantity: positiveQuantity,
  batchId: optionalChoice,
  note: optional(500),
});
export type RemoveStockInput = z.input<typeof removeStockSchema>;

export const countStockSchema = z.object({
  countedQuantity: wholeNumber("Enter what is on the shelf, 0 or more"),
  batchId: optionalChoice,
  note: optional(500),
});
export type CountStockInput = z.input<typeof countStockSchema>;

export type AdjustBody =
  | ({ kind: "ADD"; unitCostMinor: number } & Omit<z.output<typeof addStockSchema>, "unitCost">)
  | ({ kind: "REMOVE" } & z.output<typeof removeStockSchema>)
  | ({ kind: "COUNT" } & z.output<typeof countStockSchema>);

export function addStockToBody({ unitCost, ...values }: z.output<typeof addStockSchema>): AdjustBody {
  return { kind: "ADD", ...values, unitCostMinor: unitCost };
}
