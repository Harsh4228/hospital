import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';

export const PO_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'] as const;
export const RETURN_REASONS = ['DAMAGED', 'EXPIRED', 'WRONG_ITEM', 'QUALITY_ISSUE', 'EXCESS', 'OTHER'] as const;

const id = z.uuid();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
const quantity = z.number().int('Enter a whole number').positive('Enter a quantity above 0').max(1_000_000);

// ---- Purchase orders --------------------------------------------------------------------------

const orderLine = z.object({
  itemId: id,
  quantity,
  // Paise per unit, before tax.
  unitRateMinor: z.number().int().min(0).max(100_000_000),
  // Basis points: 1800 is 18%. GST slabs go up to 28%.
  taxRateBasisPoints: z.number().int().min(0).max(10_000).default(0),
});

export const createPurchaseOrderBody = z.object({
  supplierId: id,
  expectedDate: z.iso.date('Enter a date as YYYY-MM-DD').nullish().transform((value) => value ?? null),
  notes: optionalText(1000),
  lines: z
    .array(orderLine)
    .min(1, 'Add at least one item')
    .max(200)
    .refine((lines) => new Set(lines.map((l) => l.itemId)).size === lines.length, 'Each item once: add up the quantity instead'),
});

// Edits send the whole order again, with the version loaded.
export const updatePurchaseOrderBody = createPurchaseOrderBody.extend({ version });

export const versionBody = z.object({ version });
export const rejectPurchaseOrderBody = z.object({ version, reason: z.string().trim().min(1, 'Say why the order is rejected').max(500) });
export const cancelPurchaseOrderBody = z.object({ version, reason: optionalText(500) });

export const listPurchaseOrdersQuery = paginationQuery.extend({
  status: z.enum(PO_STATUSES).optional(),
  supplierId: id.optional(),
  sort: sortQuery(['createdAt', 'poNumber', 'expectedDate', 'totalMinor']),
});

// ---- Vendor returns ---------------------------------------------------------------------------

export const createVendorReturnBody = z.object({
  supplierId: id,
  reason: z.enum(RETURN_REASONS),
  note: optionalText(500),
  lines: z
    .array(z.object({ batchId: id, quantity }))
    .min(1, 'Add at least one batch')
    .max(100)
    .refine((lines) => new Set(lines.map((l) => l.batchId)).size === lines.length, 'Each batch once: add up the quantity instead'),
});

export const listVendorReturnsQuery = paginationQuery.extend({
  supplierId: id.optional(),
  sort: sortQuery(['returnedAt', 'returnNumber']),
});

export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderBody>;
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderBody>;
export type ListPurchaseOrdersQuery = z.infer<typeof listPurchaseOrdersQuery>;
export type CreateVendorReturnInput = z.infer<typeof createVendorReturnBody>;
export type ListVendorReturnsQuery = z.infer<typeof listVendorReturnsQuery>;
