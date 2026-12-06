import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';

export const NATURES = ['ASSET', 'LIABILITY', 'INCOME', 'EXPENSE', 'EQUITY'] as const;
export type Nature = (typeof NATURES)[number];
export const VOUCHER_TYPES = ['RECEIPT', 'PAYMENT', 'JOURNAL', 'CONTRA'] as const;
export type VoucherType = (typeof VOUCHER_TYPES)[number];

// The longest range a statement or export covers.
export const MAX_RANGE_DAYS = 366;

const isoDay = z.iso.date({ error: 'Enter a date as YYYY-MM-DD' });
const code = z
  .string()
  .trim()
  .min(1, 'Enter a code')
  .max(20)
  .transform((v) => v.toUpperCase());
const name = z.string().trim().min(2, 'Enter a name').max(100);
const paise = z.number().int('Amounts are in paise (whole numbers)').min(0).max(100_000_000_000);

export const idParams = z.object({ id: z.uuid() });

export const createGroupBody = z.object({ code, name, nature: z.enum(NATURES) });
export type CreateGroupInput = z.infer<typeof createGroupBody>;

export const createLedgerBody = z.object({
  groupId: z.uuid(),
  code,
  name,
  cashOrBank: z.boolean().default(false),
  openingBalanceMinor: z.number().int().default(0),
});
export type CreateLedgerInput = z.infer<typeof createLedgerBody>;

export const updateLedgerBody = z.object({
  version,
  name: name.optional(),
  groupId: z.uuid().optional(),
  cashOrBank: z.boolean().optional(),
  openingBalanceMinor: z.number().int().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateLedgerInput = z.infer<typeof updateLedgerBody>;

export const voucherLine = z.object({
  ledgerId: z.uuid(),
  debitMinor: paise,
  creditMinor: paise,
  note: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => v || null),
});
export type VoucherLineInput = z.infer<typeof voucherLine>;

export const createVoucherBody = z.object({
  type: z.enum(VOUCHER_TYPES),
  voucherDate: isoDay,
  narration: z.string().trim().min(3, 'Enter the narration').max(500),
  lines: z.array(voucherLine).min(2, 'A voucher needs at least two lines').max(50),
});
export type CreateVoucherInput = z.infer<typeof createVoucherBody>;

export const listVouchersQuery = paginationQuery.extend({
  type: z.enum(VOUCHER_TYPES).optional(),
  from: isoDay.optional(),
  to: isoDay.optional(),
  sort: sortQuery(['voucherDate', 'voucherNumber', 'totalMinor']),
});
export type ListVouchersQuery = z.infer<typeof listVouchersQuery>;

export const reverseBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });
export type ReverseInput = z.infer<typeof reverseBody>;

export const rangeQuery = z.object({ from: isoDay, to: isoDay });
export type RangeQuery = z.infer<typeof rangeQuery>;

export const dateQuery = z.object({ date: isoDay });
export const dayEndBody = z.object({ date: isoDay });
export const trialBalanceQuery = z.object({ asOn: isoDay.optional() });
