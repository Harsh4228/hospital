import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';

export const CATEGORIES = ['MEDICAL_EQUIPMENT', 'IT', 'FURNITURE', 'VEHICLE', 'ELECTRICAL', 'OTHER'] as const;
export type Category = (typeof CATEGORIES)[number];
export const STATUSES = ['IN_USE', 'UNDER_MAINTENANCE', 'OUT_OF_ORDER', 'CONDEMNED'] as const;
// Condemning has its own action, with a reason.
export const EDITABLE_STATUSES = ['IN_USE', 'UNDER_MAINTENANCE', 'OUT_OF_ORDER'] as const;
export const BREAKDOWN_STATUSES = ['OPEN', 'ASSIGNED', 'RESOLVED'] as const;
export const CALIBRATION_RESULTS = ['PASS', 'FAIL'] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const isoDay = z.iso.date({ error: 'Enter a date as YYYY-MM-DD' });
const optionalDay = isoDay.nullish().transform((v) => v ?? null);
const paise = z.coerce.number().int().min(0).max(100_000_000_000);

export const idParams = z.object({ id: z.uuid() });

// ---- Assets ------------------------------------------------------------------------------------

export const listAssetsQuery = paginationQuery.extend({
  status: z.enum(STATUSES).optional(),
  category: z.enum(CATEGORIES).optional(),
  departmentId: z.uuid().optional(),
  sort: sortQuery(['assetTag', 'name', 'purchaseDate', 'createdAt']),
});

const assetFields = {
  name: z.string().trim().min(2, 'Enter the asset name').max(160),
  category: z.enum(CATEGORIES),
  make: optionalText(120),
  model: optionalText(120),
  serialNumber: optionalText(120),
  departmentId: z.uuid().nullish().transform((v) => v ?? null),
  location: optionalText(160),
  supplier: optionalText(160),
  purchaseDate: optionalDay,
  costPaise: paise.default(0),
  salvagePaise: paise.default(0),
  usefulLifeYears: z.coerce.number().int().min(1).max(50).nullish().transform((v) => v ?? null),
  warrantyEndsOn: optionalDay,
  amcEndsOn: optionalDay,
};

const salvageBelowCost = (b: { costPaise: number; salvagePaise: number }) => b.salvagePaise <= b.costPaise;
const salvageMessage = { path: ['salvagePaise'], message: 'The salvage value cannot be more than the cost' };

export const createAssetBody = z.object(assetFields).refine(salvageBelowCost, salvageMessage);

export const updateAssetBody = z
  .object({ version, ...assetFields, status: z.enum(EDITABLE_STATUSES) })
  .refine(salvageBelowCost, salvageMessage);

export const condemnBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

// ---- Preventive maintenance --------------------------------------------------------------------

const checklist = z.array(z.string().trim().min(1).max(200)).max(50).default([]);

export const createScheduleBody = z.object({
  title: z.string().trim().min(2, 'Enter what the maintenance is').max(160),
  frequencyDays: z.coerce.number().int().min(1).max(3650),
  nextDueOn: isoDay,
  checklist,
});

export const updateScheduleBody = z.object({
  version,
  title: z.string().trim().min(2, 'Enter what the maintenance is').max(160),
  frequencyDays: z.coerce.number().int().min(1).max(3650),
  nextDueOn: isoDay,
  checklist,
  isActive: z.boolean(),
});

export const recordVisitBody = z.object({
  version,
  doneOn: isoDay,
  results: z.array(z.object({ item: z.string().trim().min(1).max(200), ok: z.boolean() })).max(50).default([]),
  vendor: optionalText(160),
  costPaise: paise.default(0),
  notes: optionalText(500),
});

export const dueQuery = paginationQuery.extend({
  // Also list what falls due within this many days (0: overdue and due today only).
  withinDays: z.coerce.number().int().min(0).max(365).default(7),
});

// ---- Breakdowns --------------------------------------------------------------------------------

export const listBreakdownsQuery = paginationQuery.extend({
  status: z.enum(BREAKDOWN_STATUSES).optional(),
  assetId: z.uuid().optional(),
  // Open and assigned tickets only.
  unresolved: booleanQuery,
  sort: sortQuery(['reportedAt']),
});

export const reportBreakdownBody = z.object({
  assetId: z.uuid(),
  description: z.string().trim().min(3, 'Describe the fault').max(500),
});

export const assignBreakdownBody = z.object({ version, assignedTo: z.string().trim().min(2, 'Enter who will fix it').max(160) });

export const resolveBreakdownBody = z.object({
  version,
  resolution: z.string().trim().min(3, 'Say what was done').max(500),
  vendor: optionalText(160),
  costPaise: paise.default(0),
});

// ---- Calibration -------------------------------------------------------------------------------

// multipart/form-data fields; the certificate file is "file" (optional).
export const recordCalibrationBody = z.object({
  calibratedOn: isoDay,
  dueOn: isoDay,
  agency: optionalText(160),
  certificateNumber: optionalText(80),
  result: z.enum(CALIBRATION_RESULTS),
  notes: optionalText(500),
});

export const calibrationParams = z.object({ id: z.uuid(), calibrationId: z.uuid() });

export type ListAssetsQuery = z.infer<typeof listAssetsQuery>;
export type CreateAssetInput = z.infer<typeof createAssetBody>;
export type UpdateAssetInput = z.infer<typeof updateAssetBody>;
export type CreateScheduleInput = z.infer<typeof createScheduleBody>;
export type UpdateScheduleInput = z.infer<typeof updateScheduleBody>;
export type RecordVisitInput = z.infer<typeof recordVisitBody>;
export type DueQuery = z.infer<typeof dueQuery>;
export type ListBreakdownsQuery = z.infer<typeof listBreakdownsQuery>;
export type ReportBreakdownInput = z.infer<typeof reportBreakdownBody>;
export type ResolveBreakdownInput = z.infer<typeof resolveBreakdownBody>;
export type RecordCalibrationInput = z.infer<typeof recordCalibrationBody>;
