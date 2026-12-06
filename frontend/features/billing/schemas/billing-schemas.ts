import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import { PAYMENT_KINDS, PAYMENT_MODES } from "../types";

// Form schemas for billing. Inputs arrive as strings from the form; each schema turns them into
// the body the API expects (numbers, paise, nulls for empty fields).

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

// Rupees typed as "45" or "45.50", sent as paise. Empty is 0 where allowed.
const rupees = (emptyIsZero: boolean) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "" && emptyIsZero) return 0;
      const minor = parseMoneyToMinor(value);
      if (minor === null) {
        ctx.addIssue({ code: "custom", message: "Enter an amount like 45 or 45.50" });
        return z.NEVER;
      }
      return minor;
    });

// One bill line as the form holds it: the service's name, price and tax ride along for the
// running total, but only the service, quantity and discount are sent; the API prices the line.
// A line already on the draft without a service (like a doctor's fee) keeps its lineId instead.
const lineSchema = z
  .object({
    serviceId: z.string().optional(),
    lineId: z.string().optional(),
    name: z.string(),
    unitPriceMinor: z.number(),
    taxRateBasisPoints: z.number(),
    quantity: z
      .string()
      .trim()
      .regex(/^\d+$/, "Enter a whole number")
      .transform(Number)
      .refine((n) => n >= 1 && n <= 1000, "Enter 1 to 1000"),
    discount: rupees(true),
  })
  .refine((line) => Boolean(line.serviceId) !== Boolean(line.lineId), {
    message: "Choose a service",
    path: ["serviceId"],
  });

export const billSchema = z
  .object({
    lines: z.array(lineSchema).min(1, "Add at least one service"),
    discountReason: optional(300),
    note: optional(500),
  })
  .superRefine((bill, ctx) => {
    bill.lines.forEach((line, index) => {
      if (line.discount > line.quantity * line.unitPriceMinor) {
        ctx.addIssue({ code: "custom", path: ["lines", index, "discount"], message: "More than the line's price" });
      }
    });
    if (bill.lines.some((l) => l.discount > 0) && !bill.discountReason) {
      ctx.addIssue({ code: "custom", path: ["discountReason"], message: "Give the reason for the discount" });
    }
  });

export type BillFormInput = z.input<typeof billSchema>;
export type BillFormValues = z.output<typeof billSchema>;
export type BillLineInput = z.input<typeof lineSchema>;

export interface BillBody {
  items: { serviceId?: string; lineId?: string; quantity: number; discountMinor: number }[];
  discountReason: string | null;
  note: string | null;
  // New bills only: null bills on the patient's category tariff; another needs a reason.
  tariffId?: string | null;
  tariffOverrideReason?: string | null;
}

export function billFormToBody(values: BillFormValues): BillBody {
  return {
    items: values.lines.map((l) => ({
      serviceId: l.serviceId || undefined,
      lineId: l.lineId || undefined,
      quantity: l.quantity,
      discountMinor: l.discount,
    })),
    discountReason: values.discountReason,
    note: values.note,
  };
}

// The running total while typing, worked out as the API does: tax on (price x quantity - discount),
// rounded to the paisa per line. The saved bill is priced by the API.
export function previewTotals(lines: { unitPriceMinor: number; taxRateBasisPoints: number; quantity: string; discount: string }[]) {
  let subtotalMinor = 0;
  let discountMinor = 0;
  let taxMinor = 0;
  for (const line of lines) {
    const quantity = /^\d+$/.test(line.quantity.trim()) ? Number(line.quantity) : 0;
    const gross = quantity * line.unitPriceMinor;
    const discount = Math.min(line.discount.trim() === "" ? 0 : (parseMoneyToMinor(line.discount) ?? 0), gross);
    subtotalMinor += gross;
    discountMinor += discount;
    taxMinor += Math.round(((gross - discount) * line.taxRateBasisPoints) / 10_000);
  }
  return { subtotalMinor, discountMinor, taxMinor, totalMinor: subtotalMinor - discountMinor + taxMinor };
}

export const paymentSchema = z.object({
  kind: z.enum(PAYMENT_KINDS),
  mode: z.enum(PAYMENT_MODES, "Choose how it is paid"),
  amount: rupees(false).refine((minor) => minor > 0, "Enter an amount above 0"),
  reference: optional(60),
  note: optional(300),
});

export type PaymentFormInput = z.input<typeof paymentSchema>;
export type PaymentFormValues = z.output<typeof paymentSchema>;

export interface PaymentBody {
  patientId: string;
  billId: string | null;
  kind: PaymentFormValues["kind"];
  mode: PaymentFormValues["mode"];
  amountMinor: number;
  reference: string | null;
  note: string | null;
}

export function paymentFormToBody({ amount, ...values }: PaymentFormValues, target: { patientId: string; billId: string | null }): PaymentBody {
  return { ...target, ...values, amountMinor: amount };
}

export const cancelSchema = z.object({ reason: z.string().trim().min(1, "Give the reason").max(300) });

// A credit note lowers what is due on a final bill, with a reason; it never edits the bill.
export const creditNoteSchema = z.object({
  amount: rupees(false).refine((minor) => minor > 0, "Enter an amount above 0"),
  reason: z.string().trim().min(5, "Say why the bill is reduced").max(300),
});

export type CreditNoteFormInput = z.input<typeof creditNoteSchema>;
export type CreditNoteFormValues = z.output<typeof creditNoteSchema>;
