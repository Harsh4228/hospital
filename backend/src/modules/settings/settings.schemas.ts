import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { RESET_RULES } from './id-formats.ts';

// Any zone the runtime can format in. Intl.supportedValuesOf lists only canonical names, so it
// rejects common aliases such as Asia/Kolkata (listed as Asia/Calcutta).
function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';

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

// ---- Hospital profile -------------------------------------------------------

export const updateHospitalBody = z.object({
  name,
  legalName: optionalText(160),
  // The logo is set by uploading a file (POST /settings/hospital/logo), not here.
  addressLine1: z.string().trim().min(1).max(160),
  addressLine2: optionalText(160),
  city: z.string().trim().min(1).max(80),
  state: z.string().trim().min(1).max(80),
  postalCode: z.string().trim().min(1).max(12),
  country: z.string().trim().length(2).transform((value) => value.toUpperCase()),
  phone: z.string().trim().min(6).max(20),
  email: z.email().max(160).nullish().transform((value) => value || null),
  website: z.url().max(200).nullish().transform((value) => value || null),
  taxNumber: optionalText(30),
  registrationNumber: optionalText(60),
  // ABDM Health Facility Registry ID, e.g. IN2910000123.
  hfrId: z
    .string()
    .trim()
    .toUpperCase()
    .refine((value) => value === '' || /^IN[0-9A-Z]{8,12}$/.test(value), 'An HFR ID starts with IN, like IN2910000123')
    .nullish()
    .transform((value) => value || null),
  timezone: z.string().max(64).refine(isTimeZone, 'Unknown time zone'),
  currency: z.string().trim().length(3).transform((value) => value.toUpperCase()),
  sessionIdleMinutes: z.number().int().min(5).max(120),
  version,
});

export type UpdateHospitalInput = z.infer<typeof updateHospitalBody>;

// Logo files are named by the API: a random UUID and the extension of the detected type.
export const logoFileParams = z.object({ file: z.string().regex(/^[0-9a-f-]{36}\.(png|jpg)$/, 'Unknown logo file') });

// ---- Departments ------------------------------------------------------------

export const DEPARTMENT_KINDS = ['CLINICAL', 'DIAGNOSTIC', 'SUPPORT', 'ADMINISTRATIVE'] as const;

export const listDepartmentsQuery = paginationQuery.extend({
  kind: z.enum(DEPARTMENT_KINDS).optional(),
  isActive: booleanQuery,
  sort: sortQuery(['name', 'code', 'kind']),
});

export const createDepartmentBody = z.object({
  code,
  name,
  kind: z.enum(DEPARTMENT_KINDS),
});

export const updateDepartmentBody = createDepartmentBody.partial().extend({
  isActive: z.boolean().optional(),
  version,
});

export type ListDepartmentsQuery = z.infer<typeof listDepartmentsQuery>;
export type CreateDepartmentInput = z.infer<typeof createDepartmentBody>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentBody>;

// ---- Taxes ------------------------------------------------------------------

export const listTaxesQuery = z.object({ isActive: booleanQuery });

export const createTaxBody = z.object({
  name: z.string().trim().min(1).max(60),
  // 1800 = 18.00%
  rateBasisPoints: z.number().int().min(0).max(10000),
});

export const updateTaxBody = createTaxBody.partial().extend({
  isActive: z.boolean().optional(),
  version,
});

export type ListTaxesQuery = z.infer<typeof listTaxesQuery>;
export type CreateTaxInput = z.infer<typeof createTaxBody>;
export type UpdateTaxInput = z.infer<typeof updateTaxBody>;

// ---- Services (charge master) -----------------------------------------------

export const SERVICE_CATEGORIES = ['CONSULTATION', 'PROCEDURE', 'ROOM', 'LAB_TEST', 'IMAGING', 'NURSING', 'OTHER'] as const;

export const listServicesQuery = paginationQuery.extend({
  category: z.enum(SERVICE_CATEGORIES).optional(),
  departmentId: z.uuid().optional(),
  isActive: booleanQuery,
  sort: sortQuery(['name', 'code', 'price']),
});

export const createServiceBody = z.object({
  code,
  name,
  category: z.enum(SERVICE_CATEGORIES),
  departmentId: z.uuid().nullish().transform((value) => value ?? null),
  // Minor units (paise / cents); the UI converts from rupees.
  priceMinor: z.number().int().min(0).max(100_000_000_00),
  taxId: z.uuid().nullish().transform((value) => value ?? null),
  // HSN (goods) or SAC (services) code printed on GST bills.
  hsnSac: z
    .string()
    .trim()
    .regex(/^\d{4,8}$/, 'Enter the HSN or SAC code as 4 to 8 digits')
    .nullish()
    .transform((value) => value ?? null),
});

export const updateServiceBody = createServiceBody.partial().extend({
  isActive: z.boolean().optional(),
  version,
});

export type ListServicesQuery = z.infer<typeof listServicesQuery>;
export type CreateServiceInput = z.infer<typeof createServiceBody>;
export type UpdateServiceInput = z.infer<typeof updateServiceBody>;

// ---- ID formats -------------------------------------------------------------

export const idFormatParams = z.object({ key: z.string().regex(/^[a-z_]{2,40}$/) });

export const updateIdFormatBody = z.object({
  version,
  prefix: z
    .string()
    .trim()
    .min(1)
    .max(10)
    .regex(/^[A-Za-z0-9]+$/, 'Use letters and numbers only')
    .transform((value) => value.toUpperCase())
    .optional(),
  includeYear: z.boolean().optional(),
  padding: z.number().int().min(3).max(10).optional(),
  resetRule: z.enum(RESET_RULES).optional(),
  // Only allowed to move forward, so numbers already issued are never reused.
  nextValue: z.number().int().min(1).optional(),
});

export type UpdateIdFormatInput = z.infer<typeof updateIdFormatBody>;
