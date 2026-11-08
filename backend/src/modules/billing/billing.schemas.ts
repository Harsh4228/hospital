import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';

export const BILL_STATUSES = ['DRAFT', 'FINAL', 'CANCELLED'] as const;
export const PAYMENT_KINDS = ['PAYMENT', 'DEPOSIT', 'REFUND'] as const;
export const PAYMENT_MODES = ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'ADVANCE'] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
const id = z.uuid();
const day = z.iso.date('Enter a date as YYYY-MM-DD');
// Up to ₹1 crore in one bill line or receipt: large enough for any stay, small enough to catch a typo.
const money = z.number().int('Amounts are whole paise').max(1_000_000_000);

export const idParams = z.object({ id });
export const patientParams = z.object({ patientId: id });

// ---- Bills -------------------------------------------------------------------------------------

// A service from the master, or (lineId) a line already on the draft with no service, such as a
// doctor's fee, kept at its price.
const billItem = z
  .object({
    serviceId: id.optional(),
    lineId: id.optional(),
    quantity: z.number().int('Enter a whole number').positive('Enter a quantity above 0').max(1000),
    discountMinor: money.min(0).default(0),
  })
  .refine((item) => Boolean(item.serviceId) !== Boolean(item.lineId), { message: 'Choose a service', path: ['serviceId'] });

const items = z.array(billItem).min(1, 'Add at least one service').max(100);

export const createBillBody = z.object({
  patientId: id,
  note: optionalText(500),
  discountReason: optionalText(300),
  items,
});

export const updateBillBody = z.object({
  note: optionalText(500).optional(),
  discountReason: optionalText(300).optional(),
  items: items.optional(),
  version,
});

export const finaliseBillBody = z.object({ version });

export const cancelBillBody = z.object({ reason: z.string().trim().min(1, 'Give the reason').max(300), version });

export const listBillsQuery = paginationQuery.extend({
  sort: sortQuery(['createdAt', 'billNumber', 'totalMinor']),
  patientId: id.optional(),
  status: z.enum(BILL_STATUSES).optional(),
  unpaid: booleanQuery,
  from: day.optional(),
  to: day.optional(),
});

// ---- Payments ----------------------------------------------------------------------------------

export const createPaymentBody = z.object({
  patientId: id,
  billId: id.nullish().transform((value) => value ?? null),
  kind: z.enum(PAYMENT_KINDS),
  mode: z.enum(PAYMENT_MODES),
  amountMinor: money.positive('Enter an amount above 0'),
  reference: optionalText(60),
  note: optionalText(300),
});

export const listPaymentsQuery = paginationQuery.extend({
  sort: sortQuery(['receivedAt', 'amountMinor']),
  patientId: id.optional(),
  billId: id.optional(),
  kind: z.enum(PAYMENT_KINDS).optional(),
  mode: z.enum(PAYMENT_MODES).optional(),
  from: day.optional(),
  to: day.optional(),
});

export const patientServicesQuery = paginationQuery.pick({ page: true, pageSize: true });

export const collectionsQuery = z.object({ date: day });

export type BillItemInput = z.infer<typeof billItem>;
export type CreateBillInput = z.infer<typeof createBillBody>;
export type UpdateBillInput = z.infer<typeof updateBillBody>;
export type CancelBillInput = z.infer<typeof cancelBillBody>;
export type ListBillsQuery = z.infer<typeof listBillsQuery>;
export type CreatePaymentInput = z.infer<typeof createPaymentBody>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuery>;
export type PatientServicesQuery = z.infer<typeof patientServicesQuery>;
