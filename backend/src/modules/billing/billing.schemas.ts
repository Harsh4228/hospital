import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';

export const BILL_STATUSES = ['DRAFT', 'FINAL', 'CANCELLED'] as const;
export const PAYMENT_KINDS = ['PAYMENT', 'DEPOSIT', 'REFUND'] as const;
export const PAYMENT_MODES = ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'ADVANCE'] as const;
export const PAYER_KINDS = ['SELF', 'CORPORATE', 'INSURANCE', 'SCHEME'] as const;
export const PATIENT_CATEGORIES = ['GENERAL', 'VIP', 'STAFF', 'CORPORATE', 'PMJAY', 'CGHS', 'ECHS', 'OTHER_SCHEME'] as const;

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

// The tariff comes from the patient's category; choosing another needs a reason.
export const createBillBody = z
  .object({
    patientId: id,
    note: optionalText(500),
    discountReason: optionalText(300),
    tariffId: id.nullish().transform((value) => value ?? null),
    tariffOverrideReason: optionalText(300),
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
  payerKind: z.enum(PAYER_KINDS).optional(),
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

// ---- Tariffs and corporate clients ------------------------------------------------------------

const code = z.string().trim().min(1, 'Enter a code').max(20).regex(/^[A-Za-z0-9_-]+$/, 'Letters, digits, - and _ only').transform((v) => v.toUpperCase());

export const tariffBody = z
  .object({
    code,
    name: z.string().trim().min(2, 'Enter a name').max(120),
    payerKind: z.enum(PAYER_KINDS).default('SELF'),
    categories: z.array(z.enum(PATIENT_CATEGORIES)).max(8).default([]),
    corporateId: id.nullish().transform((value) => value ?? null),
    payerShareBasisPoints: z.number().int().min(0).max(10_000).default(0),
    isActive: z.boolean().default(true),
    note: optionalText(300),
  })
  .superRefine((t, ctx) => {
    if (t.payerKind === 'SELF' && t.payerShareBasisPoints > 0) ctx.addIssue({ code: 'custom', path: ['payerShareBasisPoints'], message: 'A self-pay tariff has no payer share' });
    if (t.payerKind === 'CORPORATE' && !t.corporateId) ctx.addIssue({ code: 'custom', path: ['corporateId'], message: 'Choose the company' });
  });

export const updateTariffBody = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  categories: z.array(z.enum(PATIENT_CATEGORIES)).max(8).optional(),
  payerShareBasisPoints: z.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
  note: optionalText(300).optional(),
  version,
});

// Replaces the tariff's whole rate list. A service left out is billed at the master price.
export const tariffRatesBody = z.object({
  rates: z.array(z.object({ serviceId: id, priceMinor: money.min(0) })).max(2000),
  version,
});

export const listTariffsQuery = paginationQuery.extend({ active: booleanQuery });

export const corporateBody = z.object({
  code,
  name: z.string().trim().min(2, 'Enter the company name').max(160),
  contactName: optionalText(120),
  phone: optionalText(20),
  email: z.email('Enter a valid email').nullish().transform((v) => v || null),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'Enter a 15-character GSTIN')
    .nullish()
    .or(z.literal('').transform(() => null)),
  address: optionalText(300),
  creditDays: z.number().int().min(0).max(365).default(30),
  creditLimitMinor: money.min(0).nullish().transform((v) => v ?? null),
  isActive: z.boolean().default(true),
});

export const updateCorporateBody = corporateBody.partial().omit({ code: true }).extend({ version });

export const listCorporatesQuery = paginationQuery.extend({ active: booleanQuery });

export const tariffForPatientQuery = z.object({ patientId: id });

// ---- Credit notes ------------------------------------------------------------------------------

export const creditNoteBody = z.object({
  amountMinor: money.positive('Enter an amount above 0'),
  reason: z.string().trim().min(5, 'Say why the bill is reduced').max(300),
  version,
});

export const listCreditNotesQuery = paginationQuery.extend({ billId: id.optional(), patientId: id.optional() });

export type TariffInput = z.infer<typeof tariffBody>;
export type UpdateTariffInput = z.infer<typeof updateTariffBody>;
export type TariffRatesInput = z.infer<typeof tariffRatesBody>;
export type ListTariffsQuery = z.infer<typeof listTariffsQuery>;
export type CorporateInput = z.infer<typeof corporateBody>;
export type UpdateCorporateInput = z.infer<typeof updateCorporateBody>;
export type ListCorporatesQuery = z.infer<typeof listCorporatesQuery>;
export type CreditNoteInput = z.infer<typeof creditNoteBody>;
export type ListCreditNotesQuery = z.infer<typeof listCreditNotesQuery>;

// ---- Packages (fixed-price surgeries and bundles) ---------------------------------------------

const packageServices = z
  .array(z.object({ serviceId: id, quantity: z.number().int('Enter a whole number').positive('Enter a quantity above 0').max(1000) }))
  .max(200);

export const packageBody = z.object({
  code,
  name: z.string().trim().min(2, 'Enter a name').max(120),
  priceMinor: money.min(0),
  taxName: optionalText(60),
  taxRateBasisPoints: z.number().int().min(0).max(10_000).default(0),
  validityDays: z.number().int().min(1).max(365).default(30),
  exclusions: optionalText(1000),
  isActive: z.boolean().default(true),
  services: packageServices.default([]),
});

export const updatePackageBody = packageBody.partial().omit({ code: true }).extend({ version });

export const listPackagesQuery = paginationQuery.extend({ active: booleanQuery });

export const applyPackageBody = z.object({ packageId: id, version });
export const removePackageBody = z.object({ version });

export type PackageInput = z.infer<typeof packageBody>;
export type UpdatePackageInput = z.infer<typeof updatePackageBody>;
export type ListPackagesQuery = z.infer<typeof listPackagesQuery>;
export type ApplyPackageInput = z.infer<typeof applyPackageBody>;
export type RemovePackageInput = z.infer<typeof removePackageBody>;
