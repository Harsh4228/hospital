import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';

const id = z.uuid();
const day = z.iso.date('Enter a date as YYYY-MM-DD');

export const idParams = z.object({ id });
export const visitIdParams = z.object({ visitId: id });
export const admissionIdParams = z.object({ admissionId: id });

// ---- Medicine Master --------------------------------------------------------

export const listMedicinesQuery = paginationQuery.extend({
  category: z.string().trim().optional(),
  isActive: booleanQuery,
  lowStock: booleanQuery,
});

export const createMedicineBody = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(120),
  genericName: z.string().trim().max(120).nullish().transform((v) => v || null),
  category: z.string().trim().max(60).nullish().transform((v) => v || null),
  form: z.string().trim().min(1).max(30),
  strength: z.string().trim().max(60).nullish().transform((v) => v || null),
  unit: z.string().trim().max(20).default('unit'),
  priceMinor: z.coerce.number().int().min(0),
  taxPercent: z.coerce.number().int().min(0).max(100).default(0),
  reorderLevel: z.coerce.number().int().min(0).default(0),
});

export const updateMedicineBody = z.object({
  version,
  name: z.string().trim().min(1).max(120).optional(),
  genericName: z.string().trim().max(120).nullish().transform((v) => (v === undefined ? undefined : v || null)),
  category: z.string().trim().max(60).nullish().transform((v) => (v === undefined ? undefined : v || null)),
  form: z.string().trim().min(1).max(30).optional(),
  strength: z.string().trim().max(60).nullish().transform((v) => (v === undefined ? undefined : v || null)),
  unit: z.string().trim().max(20).optional(),
  priceMinor: z.coerce.number().int().min(0).optional(),
  taxPercent: z.coerce.number().int().min(0).max(100).optional(),
  reorderLevel: z.coerce.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

// ---- Batches ----------------------------------------------------------------

export const listBatchesQuery = paginationQuery.extend({
  medicineId: id.optional(),
  expiringDays: z.coerce.number().int().min(1).optional(),
  expired: booleanQuery,
  inStock: booleanQuery,
});

// ---- Purchases (Goods Received) ----------------------------------------------

export const listPurchasesQuery = paginationQuery.extend({
  supplierId: id.optional(),
});

export const createPurchaseLineSchema = z.object({
  medicineId: id,
  batchNumber: z.string().trim().min(1).max(40),
  expiryDate: day,
  quantity: z.coerce.number().int().min(1),
  unitCostMinor: z.coerce.number().int().min(0),
  mrpMinor: z.coerce.number().int().min(0).default(0),
});

export const createPurchaseBody = z.object({
  supplierId: id,
  supplierInvoiceNumber: z.string().trim().max(50).nullish().transform((v) => v || null),
  invoiceDate: day.nullish().transform((v) => v || null),
  note: z.string().trim().max(300).nullish().transform((v) => v || null),
  lines: z.array(createPurchaseLineSchema).min(1),
});

// ---- Adjustments ------------------------------------------------------------

export const createAdjustmentBody = z.object({
  medicineId: id,
  batchId: id.nullish().transform((v) => v || null),
  kind: z.enum(['ADD', 'REMOVE', 'COUNT', 'WRITE_OFF_EXPIRED']),
  reason: z.string().trim().min(1).max(200),
  quantityChange: z.coerce.number().int(),
  note: z.string().trim().max(300).nullish().transform((v) => v || null),
});

// ---- Prescriptions & Dispensing ----------------------------------------------

export const listPrescriptionsQuery = paginationQuery.extend({
  doctorId: id.optional(),
  date: day.optional(),
});

export const dispenseItemSchema = z.object({
  prescriptionItemId: id.nullish().transform((v) => v || null),
  medicineId: id,
  batchId: id,
  quantity: z.coerce.number().int().min(1),
  substitutionReason: z.string().trim().max(200).nullish().transform((v) => v || null),
});

export const dispensePrescriptionBody = z.object({
  visitId: id,
  patientId: id,
  note: z.string().trim().max(300).nullish().transform((v) => v || null),
  // Required only when a medicine matches a recorded drug allergy (the API answers ALLERGY_WARNING).
  allergyOverrideReason: z.string().trim().max(300).nullish().transform((v) => v || null),
  items: z.array(dispenseItemSchema).min(1),
});

// ---- Sales ------------------------------------------------------------------

export const listSalesQuery = paginationQuery.extend({
  patientId: id.optional(),
  from: day.optional(),
  to: day.optional(),
});

export const createSaleItemSchema = z.object({
  medicineId: id,
  batchId: id,
  quantity: z.coerce.number().int().min(1),
});

export const createSaleBody = z.object({
  patientId: id.nullish().transform((v) => v || null),
  note: z.string().trim().max(300).nullish().transform((v) => v || null),
  // Required only when a medicine matches a recorded drug allergy (the API answers ALLERGY_WARNING).
  allergyOverrideReason: z.string().trim().max(300).nullish().transform((v) => v || null),
  items: z.array(createSaleItemSchema).min(1),
});

// ---- Returns ----------------------------------------------------------------

export const createReturnItemSchema = z.object({
  // The sale line returned against. Without it, the medicine and batch's lines are used in order.
  saleLineId: id.nullish().transform((v) => v || null),
  medicineId: id,
  batchId: id,
  quantity: z.coerce.number().int().min(1),
});

export const createReturnBody = z.object({
  // Refunds are worked out from the sale, so a return is always against one.
  saleId: id,
  reason: z.string().trim().min(1).max(300),
  items: z.array(createReturnItemSchema).min(1),
});

// ---- Ward indents -------------------------------------------------------------

const note = z.string().trim().max(300).nullish().transform((v) => v || null);

export const listIndentsQuery = paginationQuery.extend({
  status: z.enum(['REQUESTED', 'DISPENSED', 'CANCELLED']).optional(),
  admissionId: id.optional(),
  sort: sortQuery(['createdAt', 'indentNumber', 'wardName']),
});

export const indentMedicinesQuery = paginationQuery;

export const createIndentBody = z.object({
  admissionId: id,
  note,
  lines: z
    .array(z.object({ medicineId: id, quantity: z.coerce.number().int().min(1).max(10_000), note: z.string().trim().max(200).nullish().transform((v) => v || null) }))
    .min(1)
    .max(50)
    .refine((lines) => new Set(lines.map((l) => l.medicineId)).size === lines.length, 'Each medicine once; change its quantity instead'),
});

export const dispenseIndentBody = z.object({
  version,
  note,
  // Required only when a medicine matches a recorded drug allergy (the API answers ALLERGY_WARNING).
  allergyOverrideReason: note,
  // Batches are chosen by the API, first to expire first.
  items: z.array(z.object({ indentLineId: id, quantity: z.coerce.number().int().min(1) })).min(1),
});

export const cancelIndentBody = z.object({
  version,
  reason: z.string().trim().min(1).max(300),
});

// Types inferred
export type ListMedicinesQuery = z.infer<typeof listMedicinesQuery>;
export type CreateMedicineBody = z.infer<typeof createMedicineBody>;
export type UpdateMedicineBody = z.infer<typeof updateMedicineBody>;
export type ListBatchesQuery = z.infer<typeof listBatchesQuery>;
export type ListPurchasesQuery = z.infer<typeof listPurchasesQuery>;
export type CreatePurchaseBody = z.infer<typeof createPurchaseBody>;
export type CreateAdjustmentBody = z.infer<typeof createAdjustmentBody>;
export type ListPrescriptionsQuery = z.infer<typeof listPrescriptionsQuery>;
export type DispensePrescriptionBody = z.infer<typeof dispensePrescriptionBody>;
export type ListSalesQuery = z.infer<typeof listSalesQuery>;
export type CreateSaleBody = z.infer<typeof createSaleBody>;
export type CreateReturnBody = z.infer<typeof createReturnBody>;
export type ListIndentsQuery = z.infer<typeof listIndentsQuery>;
export type IndentMedicinesQuery = z.infer<typeof indentMedicinesQuery>;
export type CreateIndentBody = z.infer<typeof createIndentBody>;
export type DispenseIndentBody = z.infer<typeof dispenseIndentBody>;
export type CancelIndentBody = z.infer<typeof cancelIndentBody>;
