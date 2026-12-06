import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';

export const INVENTORY_CATEGORIES = ['CONSUMABLE', 'SURGICAL_INSTRUMENT', 'LINEN', 'EQUIPMENT', 'OTHER'] as const;
export const INDENT_STATUSES = ['REQUESTED', 'PARTLY_ISSUED', 'ISSUED', 'CANCELLED'] as const;
export const ADD_REASONS = ['OPENING_STOCK', 'FOUND', 'RETURNED', 'OTHER'] as const;
export const REMOVE_REASONS = ['DAMAGED', 'EXPIRED', 'LOST', 'USED_NOT_RECORDED', 'OTHER'] as const;
export const EXPIRY_FILTERS = ['expired', 'soon', 'ok'] as const;

const code = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[A-Za-z0-9_-]+$/, 'Use letters, numbers, - or _ only')
  .transform((value) => value.toUpperCase());
const name = z.string().trim().min(1).max(120);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
const day = z.iso.date('Enter a date as YYYY-MM-DD');
// Whole units: a box, a piece, a pair. Large enough for a year of gauze, small enough to catch a typo.
const quantity = z.number().int('Enter a whole number').positive('Enter a quantity above 0').max(1_000_000);
const id = z.uuid();
const optionalId = id.nullish().transform((value) => value ?? null);
const days = z.number().int().min(0).max(365).nullish().transform((value) => value ?? null);
const cost = z.number().int().min(0).max(100_000_000);

export const idParams = z.object({ id });

// ---- Items ------------------------------------------------------------------------------------

export const createItemBody = z.object({
  code,
  name,
  category: z.enum(INVENTORY_CATEGORIES),
  unit: z.string().trim().min(1).max(30),
  reorderLevel: z.number().int().min(0).max(1_000_000).default(0),
  // Usually ordered at a time; 0 lets the reorder list suggest topping up to twice the level.
  reorderQuantity: z.number().int().min(0).max(1_000_000).default(0),
  locationId: optionalId,
  preferredSupplierId: optionalId,
});

export const updateItemBody = createItemBody.partial().extend({ isActive: z.boolean().optional(), version });

export const listItemsQuery = paginationQuery.extend({
  category: z.enum(INVENTORY_CATEGORIES).optional(),
  isActive: booleanQuery,
  // Only items at or below their reorder level (reorder level above 0).
  lowStock: booleanQuery,
  locationId: id.optional(),
  sort: sortQuery(['name', 'code', 'category', 'quantityOnHand']),
});

// ---- Stock adjustments ------------------------------------------------------------------------

const note = optionalText(500);

// One request per change: add a new batch, take some out, or correct a count. Every one gets a
// numbered adjustment (ADJ-...) and a reason.
export const adjustStockBody = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('ADD'),
    reason: z.enum(ADD_REASONS),
    quantity,
    batchNumber: optionalText(40),
    expiryDate: day.nullish().transform((value) => value ?? null),
    unitCostMinor: cost.default(0),
    locationId: optionalId,
    note,
  }),
  z.object({
    kind: z.literal('REMOVE'),
    reason: z.enum(REMOVE_REASONS),
    quantity,
    // From this batch; without it, from the batches that expire first.
    batchId: optionalId,
    note,
  }),
  z.object({
    kind: z.literal('COUNT'),
    // What is physically there now, for this batch, or for the whole item without a batch.
    countedQuantity: z.number().int().min(0).max(1_000_000),
    batchId: optionalId,
    note,
  }),
]);

export const writeOffExpiredBody = z.object({ note });
export const removeItemBody = z.object({ version, note });

// ---- Batches and locations -------------------------------------------------------------------

export const listBatchesQuery = paginationQuery.extend({
  locationId: id.optional(),
  category: z.enum(INVENTORY_CATEGORIES).optional(),
  // expired; soon: expires within 30 days; ok: later or no expiry.
  expiry: z.enum(EXPIRY_FILTERS).optional(),
  sort: sortQuery(['expiryDate', 'quantity', 'receivedAt', 'itemName']),
});

export const createLocationBody = z.object({
  code,
  name,
  description: optionalText(200),
});
export const updateLocationBody = createLocationBody.partial().extend({ isActive: z.boolean().optional(), version });
export const listLocationsQuery = paginationQuery.extend({
  isActive: booleanQuery,
  sort: sortQuery(['name', 'code']),
});

// ---- Suppliers --------------------------------------------------------------------------------

export const createSupplierBody = z.object({
  name,
  contactPerson: optionalText(120),
  phone: optionalText(20),
  email: z.email().max(160).nullish().transform((value) => value || null),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^\d{2}[A-Z0-9]{13}$/, 'A GSTIN has 15 characters, starting with 2 digits')
    .nullish()
    .transform((value) => value || null),
  address: optionalText(300),
  city: optionalText(80),
  state: optionalText(80),
  postalCode: optionalText(12),
  paymentTermsDays: days,
  leadTimeDays: days,
  notes: optionalText(500),
});

export const updateSupplierBody = createSupplierBody.partial().extend({ isActive: z.boolean().optional(), version });

export const listSuppliersQuery = paginationQuery.extend({
  isActive: booleanQuery,
  sort: sortQuery(['name']),
});

// ---- Goods received ---------------------------------------------------------------------------

export const createPurchaseBody = z.object({
  supplierId: id,
  supplierInvoiceNumber: optionalText(40),
  invoiceDate: day.nullish().transform((value) => value ?? null),
  note: optionalText(500),
  // Received against an approved purchase order: every line then names its order line.
  purchaseOrderId: optionalId,
  lines: z
    .array(
      z.object({
        itemId: id,
        purchaseOrderLineId: optionalId,
        batchNumber: optionalText(40),
        expiryDate: day.nullish().transform((value) => value ?? null),
        quantity,
        // Paise per unit, as on the supplier's invoice.
        unitCostMinor: cost,
        // Where this batch is put; the item's usual place when empty.
        locationId: optionalId,
      }),
    )
    .min(1, 'Add at least one item')
    .max(200),
});

export const listPurchasesQuery = paginationQuery.extend({
  supplierId: id.optional(),
  sort: sortQuery(['receivedAt', 'purchaseNumber']),
});

// ---- Indents ----------------------------------------------------------------------------------

export const createIndentBody = z.object({
  departmentId: id,
  note: optionalText(500),
  lines: z
    .array(z.object({ itemId: id, quantity }))
    .min(1, 'Add at least one item')
    .max(100)
    .refine((lines) => new Set(lines.map((l) => l.itemId)).size === lines.length, 'Each item once: add up the quantity instead'),
});

export const issueIndentBody = z.object({
  version,
  // What the store hands over now, per indent line. 0 skips a line for now.
  lines: z
    .array(z.object({ lineId: id, quantity: z.number().int().min(0).max(1_000_000) }))
    .min(1)
    .refine((lines) => lines.some((l) => l.quantity > 0), 'Issue at least one item'),
});

export const cancelIndentBody = z.object({ version });

export const listIndentsQuery = paginationQuery.extend({
  status: z.enum(INDENT_STATUSES).optional(),
  departmentId: id.optional(),
  sort: sortQuery(['requestedAt', 'indentNumber']),
});

export type CreateItemInput = z.infer<typeof createItemBody>;
export type UpdateItemInput = z.infer<typeof updateItemBody>;
export type ListItemsQuery = z.infer<typeof listItemsQuery>;
export type CreateSupplierInput = z.infer<typeof createSupplierBody>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierBody>;
export type ListSuppliersQuery = z.infer<typeof listSuppliersQuery>;
export type CreatePurchaseInput = z.infer<typeof createPurchaseBody>;
export type ListPurchasesQuery = z.infer<typeof listPurchasesQuery>;
export type CreateIndentInput = z.infer<typeof createIndentBody>;
export type IssueIndentInput = z.infer<typeof issueIndentBody>;
export type ListIndentsQuery = z.infer<typeof listIndentsQuery>;
export type AdjustStockInput = z.infer<typeof adjustStockBody>;
export type ListBatchesQuery = z.infer<typeof listBatchesQuery>;
export type CreateLocationInput = z.infer<typeof createLocationBody>;
export type UpdateLocationInput = z.infer<typeof updateLocationBody>;
export type ListLocationsQuery = z.infer<typeof listLocationsQuery>;
