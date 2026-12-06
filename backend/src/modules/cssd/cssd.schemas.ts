import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';

// The life of an instrument set:
//   DIRTY / NEEDS_REPROCESSING --load--> IN_CYCLE --both indicators pass--> AVAILABLE (sterile, with expiry)
//   AVAILABLE (not expired) --issue--> ISSUED --return--> DIRTY
//   A failed indicator sends every set of that load (wherever it is) to NEEDS_REPROCESSING.
//   An expired AVAILABLE set cannot be issued; it is loaded again.
export const SET_STATUSES = ['AVAILABLE', 'ISSUED', 'DIRTY', 'IN_CYCLE', 'NEEDS_REPROCESSING'] as const;
export type SetStatus = (typeof SET_STATUSES)[number];
export const METHODS = ['STEAM', 'ETO', 'PLASMA'] as const;
export const INDICATOR_RESULTS = ['PENDING', 'PASS', 'FAIL'] as const;
export type IndicatorResult = (typeof INDICATOR_RESULTS)[number];
export const CYCLE_STATUSES = ['IN_PROGRESS', 'COMPLETED', 'FAILED'] as const;

export const DEFAULT_STERILE_DAYS = 30;
export const MAX_SETS_PER_LOAD = 50;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const idParams = z.object({ id: z.uuid() });

const contentItem = z.object({
  name: z.string().trim().min(1, 'Name the instrument').max(120),
  quantity: z.coerce.number().int().min(1, 'At least 1').max(500),
});

export const setBody = z.object({
  code: z.string().trim().min(1, 'Enter a short code').max(30).toUpperCase(),
  name: z.string().trim().min(2, 'Enter the set name').max(120),
  contents: z.array(contentItem).max(200).default([]),
  departmentId: z.uuid().nullish().transform((v) => v ?? null),
  sterileDays: z.coerce.number().int().min(1, 'At least 1 day').max(365, 'At most 365 days').default(DEFAULT_STERILE_DAYS),
  isActive: z.boolean().default(true),
});
export const updateSetBody = z
  .object({
    code: setBody.shape.code,
    name: setBody.shape.name,
    contents: z.array(contentItem).max(200),
    departmentId: z.uuid().nullable(),
    sterileDays: z.coerce.number().int().min(1).max(365),
    isActive: z.boolean(),
  })
  .partial()
  .extend({ version });

export const listSetsQuery = paginationQuery.extend({
  status: z.enum(SET_STATUSES).optional(),
  // true: sterile sets past their expiry only.
  expired: booleanQuery,
  includeInactive: booleanQuery,
  sort: sortQuery(['code', 'name', 'sterileUntil', 'updatedAt']),
});

export const issueBody = z.object({ version, departmentId: z.uuid(), note: optionalText(300) });
export const returnBody = z.object({ version, note: optionalText(300) });

export const createCycleBody = z.object({
  sterilizerName: z.string().trim().min(1, 'Enter the steriliser').max(80),
  loadNumber: z.string().trim().min(1, 'Enter the load number').max(40),
  method: z.enum(METHODS),
  startedAt: z.coerce.date().optional(),
  setIds: z
    .array(z.uuid())
    .min(1, 'Choose at least one set')
    .max(MAX_SETS_PER_LOAD, `At most ${MAX_SETS_PER_LOAD} sets in one load`)
    .refine((ids) => new Set(ids).size === ids.length, 'A set is listed twice'),
  note: optionalText(500),
});

export const resultsBody = z
  .object({
    version,
    chemicalResult: z.enum(INDICATOR_RESULTS).optional(),
    biologicalResult: z.enum(INDICATOR_RESULTS).optional(),
    endedAt: z.coerce.date().nullish(),
    note: optionalText(500),
  })
  .refine((b) => b.chemicalResult !== undefined || b.biologicalResult !== undefined || b.endedAt !== undefined || b.note !== null, { message: 'Nothing to record' });

export const listCyclesQuery = paginationQuery.extend({
  status: z.enum(CYCLE_STATUSES).optional(),
  sort: sortQuery(['startedAt', 'cycleNumber']),
});

export type SetInput = z.infer<typeof setBody>;
export type UpdateSetInput = z.infer<typeof updateSetBody>;
export type ListSetsQuery = z.infer<typeof listSetsQuery>;
export type IssueInput = z.infer<typeof issueBody>;
export type ReturnInput = z.infer<typeof returnBody>;
export type CreateCycleInput = z.infer<typeof createCycleBody>;
export type ResultsInput = z.infer<typeof resultsBody>;
export type ListCyclesQuery = z.infer<typeof listCyclesQuery>;
export type SetContentItem = z.infer<typeof contentItem>;
