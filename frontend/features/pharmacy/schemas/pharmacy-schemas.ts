import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import type { CreateSupplierReturnBody, CreditSupplierReturnBody, DrugSchedule, CreateIndentBody, DispenseBody, DispenseIndentBody, MedicineBody, PurchaseBody, ReturnBody, SaleBody } from "../types";

// Form schemas for pharmacy. Inputs arrive as strings from the form; each schema turns them into
// the body the API expects (numbers, paise, nulls for empty fields).

const WHOLE = /^\d+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters`);
const required = (max: number, message: string) => text(max).min(1, message);
const orNull = (max: number) => text(max).transform((v) => v || null);

// Money and stock are whole numbers in 32-bit columns; keep typed values well inside them.
export const MAX_MINOR = 1_000_000_000; // ₹1,00,00,000 in paise
export const MAX_QUANTITY = 1_000_000;

// Rupees typed as "45" or "45.50", sent as paise. Empty is 0 where allowed.
const rupees = (emptyIsZero: boolean, maxMinor = MAX_MINOR) =>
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
      if (minor > maxMinor) {
        ctx.addIssue({ code: "custom", message: `Enter at most ₹${(maxMinor / 100).toFixed(2)}` });
        return z.NEVER;
      }
      return minor;
    });

// A quantity typed as a string: empty is allowed (left out) where `optional`; otherwise a whole
// number from 1 to `max`.
const isQuantity = (v: string, max: number) => WHOLE.test(v) && Number(v) >= 1 && Number(v) <= max;

const wholeNumber = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .regex(WHOLE, "Enter a whole number")
    .transform(Number)
    .refine((n) => n >= min && n <= max, message);

// ---- Medicine master -------------------------------------------------------

export const medicineSchema = z.object({
  code: required(30, "Enter a code").transform((v) => v.toUpperCase()),
  name: required(120, "Enter the medicine's name"),
  genericName: orNull(120),
  category: orNull(60),
  form: required(30, "Enter the form, like Tablet or Syrup"),
  strength: orNull(60),
  unit: required(20, "Enter the unit it is sold by, like strip"),
  price: rupees(false),
  taxPercent: wholeNumber(0, 100, "Enter 0 to 100"),
  reorderLevel: wholeNumber(0, 1_000_000, "Enter 0 or more"),
  // "" for a medicine that is not a controlled drug.
  schedule: z.enum(["", "H", "H1", "X", "NDPS"]).default("").transform((v): DrugSchedule | null => (v === "" ? null : v)),
});

export type MedicineFormInput = z.input<typeof medicineSchema>;
export type MedicineValues = z.output<typeof medicineSchema>;

export function medicineFormToBody({ price, ...rest }: MedicineValues): MedicineBody {
  return { ...rest, priceMinor: price };
}

// ---- Purchase (goods received) ---------------------------------------------

const purchaseLineSchema = z.object({
  medicineId: z.string().min(1, "Choose a medicine"),
  batchNumber: required(40, "Enter the batch number"),
  expiryDate: z.string().regex(DAY, "Enter the expiry date"),
  quantity: wholeNumber(1, MAX_QUANTITY, `Enter 1 to ${MAX_QUANTITY}`),
  unitCost: rupees(false),
  mrp: rupees(true),
});

export const purchaseSchema = z.object({
  supplierId: z.string().min(1, "Choose the supplier"),
  supplierInvoiceNumber: orNull(50),
  invoiceDate: z
    .string()
    .trim()
    .refine((v) => v === "" || DAY.test(v), "Enter a valid date")
    .transform((v) => v || null),
  note: orNull(300),
  lines: z.array(purchaseLineSchema).min(1, "Add at least one medicine"),
});

export type PurchaseFormInput = z.input<typeof purchaseSchema>;
export type PurchaseValues = z.output<typeof purchaseSchema>;

export function purchaseFormToBody(values: PurchaseValues): PurchaseBody {
  return {
    ...values,
    lines: values.lines.map(({ unitCost, mrp, ...line }) => ({ ...line, unitCostMinor: unitCost, mrpMinor: mrp })),
  };
}

// What a purchase costs, from the lines as typed; half-typed lines count as nothing.
export function purchaseTotalMinor(lines: readonly { quantity: string; unitCost: string }[]) {
  return lines.reduce((sum, l) => {
    const qty = WHOLE.test(l.quantity.trim()) ? Number(l.quantity) : 0;
    return sum + qty * (parseMoneyToMinor(l.unitCost) ?? 0);
  }, 0);
}

// ---- Pricing and allergy rules, the same as the API's ----------------------

// A line priced from the medicine master: tax is rounded per line, as the API does.
export function linePrice(quantity: number, priceMinor: number, taxPercent: number) {
  const grossMinor = quantity * priceMinor;
  const taxMinor = Math.round((grossMinor * taxPercent) / 100);
  return { grossMinor, taxMinor, totalMinor: grossMinor + taxMinor };
}

export function sumPrices(lines: { grossMinor: number; taxMinor: number; totalMinor: number }[]) {
  return lines.reduce(
    (sum, l) => ({ grossMinor: sum.grossMinor + l.grossMinor, taxMinor: sum.taxMinor + l.taxMinor, totalMinor: sum.totalMinor + l.totalMinor }),
    { grossMinor: 0, taxMinor: 0, totalMinor: 0 },
  );
}

// The patient's allergies found in the medicine's brand or generic name (case-insensitive).
export function allergyMatches(allergies: readonly string[], medicine: { name: string; genericName?: string | null }) {
  const names = [medicine.name, medicine.genericName ?? ""].map((n) => n.toLowerCase());
  return allergies.map((a) => a.trim()).filter((a) => a !== "" && names.some((n) => n.includes(a.toLowerCase())));
}

// The returned share of a sale line's total, rounded as the API does.
export function refundPreviewMinor(lineTotalMinor: number, lineQuantity: number, quantity: number) {
  if (lineQuantity <= 0 || quantity <= 0) return 0;
  return Math.round((lineTotalMinor * quantity) / lineQuantity);
}

// Batches that can be issued, first expiry first: in stock and not expired.
export function issuableBatches<B extends { quantity: number; expiryDate: string; isExpired?: boolean }>(batches: readonly B[]) {
  return batches.filter((b) => b.quantity > 0 && !b.isExpired).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

const overrideReason = text(300);

// ---- Dispense --------------------------------------------------------------
// One prescription line as the form holds it. Only lines with `include` are sent. A medicine other
// than the prescribed one needs a reason.

export function isSubstitution(line: { prescribedMedicineId: string | null; medicineId: string }) {
  return Boolean(line.prescribedMedicineId && line.medicineId && line.medicineId !== line.prescribedMedicineId);
}

export const dispenseLineSchema = z
  .object({
    include: z.boolean(),
    prescriptionItemId: z.string(),
    prescribedMedicineId: z.string().nullable(),
    medicineId: z.string(),
    batchId: z.string(),
    quantity: z.string().trim(),
    substitutionReason: text(200),
  })
  .superRefine((line, ctx) => {
    if (!line.include) return;
    if (!line.medicineId) ctx.addIssue({ code: "custom", path: ["medicineId"], message: "Choose the medicine to give" });
    if (!line.batchId) ctx.addIssue({ code: "custom", path: ["batchId"], message: "Choose a batch" });
    if (!isQuantity(line.quantity, MAX_QUANTITY)) {
      ctx.addIssue({ code: "custom", path: ["quantity"], message: `Enter a whole number, 1 to ${MAX_QUANTITY}` });
    }
    if (isSubstitution(line) && !line.substitutionReason) {
      ctx.addIssue({ code: "custom", path: ["substitutionReason"], message: "Give the reason for giving a different medicine" });
    }
  });

export const dispenseFormSchema = z.object({
  note: text(300),
  allergyOverrideReason: overrideReason,
  // Recorded in the controlled-drug register for scheduled medicines. Left empty, the API uses the
  // visit doctor's staff record.
  prescriberName: text(120),
  prescriberRegistrationNumber: text(60),
  items: z.array(dispenseLineSchema).refine((items) => items.some((i) => i.include), "Choose at least one medicine to dispense"),
});

export type DispenseLineValues = z.infer<typeof dispenseLineSchema>;
export type DispenseFormValues = z.infer<typeof dispenseFormSchema>;

export function dispenseFormToBody(values: DispenseFormValues, visit: { visitId: string; patientId: string }): DispenseBody {
  return {
    visitId: visit.visitId,
    patientId: visit.patientId,
    note: values.note || null,
    allergyOverrideReason: values.allergyOverrideReason || null,
    prescriberName: values.prescriberName || null,
    prescriberRegistrationNumber: values.prescriberRegistrationNumber || null,
    items: values.items
      .filter((i) => i.include)
      .map((i) => ({
        prescriptionItemId: i.prescriptionItemId,
        medicineId: i.medicineId,
        batchId: i.batchId,
        quantity: Number(i.quantity),
        substitutionReason: isSubstitution(i) ? i.substitutionReason : null,
      })),
  };
}

// ---- Counter sale ----------------------------------------------------------

export const saleLineSchema = z.object({
  medicineId: z.string().min(1, "Choose a medicine"),
  batchId: z.string().min(1, "Choose a batch"),
  quantity: z
    .string()
    .trim()
    .refine((v) => isQuantity(v, MAX_QUANTITY), `Enter a whole number, 1 to ${MAX_QUANTITY}`),
});

export const saleFormSchema = z.object({
  patientId: z.string(),
  note: text(300),
  allergyOverrideReason: overrideReason,
  // Needed when a scheduled (H, H1, X, NDPS) medicine is sold; the API refuses it otherwise.
  prescriberName: text(120).optional(),
  prescriberRegistrationNumber: text(60).optional(),
  items: z.array(saleLineSchema).min(1, "Add at least one medicine"),
});

export type SaleFormValues = z.infer<typeof saleFormSchema>;

// Sent only when filled in, so sales of unscheduled medicines stay as they were.
function prescriber(values: { prescriberName?: string; prescriberRegistrationNumber?: string }) {
  return values.prescriberName || values.prescriberRegistrationNumber
    ? { prescriberName: values.prescriberName || null, prescriberRegistrationNumber: values.prescriberRegistrationNumber || null }
    : {};
}

export function saleFormToBody(values: SaleFormValues): SaleBody {
  return {
    patientId: values.patientId || null,
    note: values.note || null,
    allergyOverrideReason: values.allergyOverrideReason || null,
    ...prescriber(values),
    items: values.items.map((i) => ({ medicineId: i.medicineId, batchId: i.batchId, quantity: Number(i.quantity) })),
  };
}

// ---- Return against a sale -------------------------------------------------
// Every sale line is listed; an empty or 0 quantity leaves it out. `returnable` is what can still go back.

export const returnLineSchema = z
  .object({
    saleLineId: z.string(),
    medicineId: z.string(),
    batchId: z.string(),
    returnable: z.number(),
    quantity: z.string().trim(),
  })
  .superRefine((line, ctx) => {
    if (line.quantity === "") return;
    if (!WHOLE.test(line.quantity)) {
      ctx.addIssue({ code: "custom", path: ["quantity"], message: "Enter a whole number" });
    } else if (Number(line.quantity) > line.returnable) {
      ctx.addIssue({ code: "custom", path: ["quantity"], message: `At most ${line.returnable} can be returned` });
    }
  });

export const returnFormSchema = z.object({
  reason: required(300, "Give the reason for the return"),
  items: z
    .array(returnLineSchema)
    .refine((items) => items.some((i) => Number(i.quantity) > 0), "Enter how many to return for at least one medicine"),
});

export type ReturnFormValues = z.infer<typeof returnFormSchema>;

export function returnFormToBody(values: ReturnFormValues, saleId: string): ReturnBody {
  return {
    saleId,
    reason: values.reason,
    items: values.items
      .filter((i) => Number(i.quantity) > 0)
      .map((i) => ({ saleLineId: i.saleLineId || null, medicineId: i.medicineId, batchId: i.batchId, quantity: Number(i.quantity) })),
  };
}

// ---- Ward indent -----------------------------------------------------------
// The ward asks for each medicine once, by quantity. The pharmacist then gives up to what was
// asked for on each line (0 skips it); the API picks the batches, first expiry first.

export const indentLineSchema = z.object({
  medicineId: z.string().min(1, "Choose a medicine"),
  quantity: wholeNumber(1, 10_000, "Enter 1 to 10000"),
  note: orNull(200),
});

export const indentFormSchema = z.object({
  note: orNull(300),
  lines: z
    .array(indentLineSchema)
    .min(1, "Add at least one medicine")
    .max(50, "Up to 50 medicines on one indent")
    .refine((lines) => new Set(lines.map((l) => l.medicineId)).size === lines.length, "Each medicine once; change its quantity instead"),
});

export type IndentFormInput = z.input<typeof indentFormSchema>;
export type IndentFormValues = z.output<typeof indentFormSchema>;

export function indentFormToBody(values: IndentFormValues, admissionId: string): CreateIndentBody {
  return { admissionId, note: values.note, lines: values.lines };
}

export const indentDispenseLineSchema = z
  .object({
    indentLineId: z.string(),
    asked: z.number(),
    quantity: z.string().trim(),
  })
  .superRefine((line, ctx) => {
    if (line.quantity === "") return;
    if (!WHOLE.test(line.quantity)) ctx.addIssue({ code: "custom", path: ["quantity"], message: "Enter a whole number" });
    else if (Number(line.quantity) > line.asked) ctx.addIssue({ code: "custom", path: ["quantity"], message: `At most ${line.asked}, as the ward asked` });
  });

export const indentDispenseSchema = z.object({
  note: text(300),
  allergyOverrideReason: overrideReason,
  prescriberName: text(120).optional(),
  prescriberRegistrationNumber: text(60).optional(),
  lines: z.array(indentDispenseLineSchema).refine((lines) => lines.some((l) => Number(l.quantity) > 0), "Enter how many to give for at least one medicine"),
});

export type IndentDispenseValues = z.infer<typeof indentDispenseSchema>;

export function indentDispenseToBody(values: IndentDispenseValues, version: number): DispenseIndentBody {
  return {
    version,
    note: values.note || null,
    allergyOverrideReason: values.allergyOverrideReason || null,
    ...prescriber(values),
    items: values.lines.filter((l) => Number(l.quantity) > 0).map((l) => ({ indentLineId: l.indentLineId, quantity: Number(l.quantity) })),
  };
}

export const cancelIndentSchema = z.object({ reason: required(300, "Give the reason to withdraw it") });
export type CancelIndentValues = z.infer<typeof cancelIndentSchema>;

// A line with no batch chosen takes its medicine's first-to-expire batch. Derived when the form is
// read (and when it is checked), never copied into form state.
export function firstBatchId(line: { batchId: string; medicineId: string }, batches: readonly { id: string; quantity: number; expiryDate: string; isExpired?: boolean }[] | undefined) {
  return line.batchId || (batches ? (issuableBatches(batches)[0]?.id ?? "") : "");
}

export function withFirstBatches<V extends { items: { batchId: string; medicineId: string }[] }>(
  values: V,
  batchesOf: (medicineId: string) => readonly { id: string; quantity: number; expiryDate: string; isExpired?: boolean }[] | undefined,
): V {
  return { ...values, items: values.items.map((line) => ({ ...line, batchId: firstBatchId(line, batchesOf(line.medicineId)) })) };
}

// ---- Wastage witness -------------------------------------------------------

export function needsWitness(kind: string) {
  return kind === "WASTAGE";
}

// ---- Return to the supplier ------------------------------------------------
// Every expired or near-expiry batch is listed; an empty or 0 quantity leaves it out.

export const supplierReturnLineSchema = z
  .object({ batchId: z.string(), available: z.number(), quantity: z.string().trim() })
  .superRefine((line, ctx) => {
    if (line.quantity === "") return;
    if (!WHOLE.test(line.quantity)) ctx.addIssue({ code: "custom", path: ["quantity"], message: "Enter a whole number" });
    else if (Number(line.quantity) > line.available) ctx.addIssue({ code: "custom", path: ["quantity"], message: `At most ${line.available}, what is in stock` });
  });

export const supplierReturnSchema = z.object({
  supplierId: z.string().min(1, "Choose the supplier"),
  reason: required(300, "Give the reason, like Expired or Near expiry"),
  note: orNull(300),
  lines: z
    .array(supplierReturnLineSchema)
    .refine((lines) => lines.some((l) => Number(l.quantity) > 0), "Enter how many to return for at least one batch")
    .refine((lines) => lines.filter((l) => Number(l.quantity) > 0).length <= 100, "Up to 100 batches on one return"),
});

export type SupplierReturnFormInput = z.input<typeof supplierReturnSchema>;
export type SupplierReturnValues = z.output<typeof supplierReturnSchema>;

export function supplierReturnToBody(values: SupplierReturnValues): CreateSupplierReturnBody {
  return {
    supplierId: values.supplierId,
    reason: values.reason,
    note: values.note,
    lines: values.lines.filter((l) => Number(l.quantity) > 0).map((l) => ({ batchId: l.batchId, quantity: Number(l.quantity) })),
  };
}

// The credit cannot be more than the return's value at cost (the API refuses CREDIT_OVER_VALUE).
export const supplierCreditSchema = (valueMinor: number) =>
  z.object({
    credit: rupees(true, valueMinor),
    creditNoteNumber: orNull(50),
  });

type SupplierCreditSchema = ReturnType<typeof supplierCreditSchema>;

export type SupplierCreditInput = z.input<SupplierCreditSchema>;
export type SupplierCreditValues = z.output<SupplierCreditSchema>;

export function supplierCreditToBody(values: SupplierCreditValues, version: number): CreditSupplierReturnBody {
  return { version, creditAmountMinor: values.credit, creditNoteNumber: values.creditNoteNumber };
}
