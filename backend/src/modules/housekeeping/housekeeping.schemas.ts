import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';

export const CLEANING_TYPES = ['ROUTINE', 'DISCHARGE', 'SPILL', 'ISOLATION'] as const;
export type CleaningType = (typeof CLEANING_TYPES)[number];
export const PRIORITIES = ['ROUTINE', 'URGENT', 'EMERGENCY'] as const;
export const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'DONE', 'VERIFIED', 'CANCELLED'] as const;
export type HousekeepingStatusValue = (typeof STATUSES)[number];
// Statuses still on the board (not verified or cancelled).
export const ACTIVE_STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'DONE'] as const;

// Used when a branch has not set its own checklist for a type.
export const DEFAULT_CHECKLISTS: Record<CleaningType, string[]> = {
  ROUTINE: ['Empty bins', 'Dust surfaces', 'Mop floor', 'Clean washroom'],
  DISCHARGE: ['Strip and bag linen', 'Disinfect mattress and bed frame', 'Wipe locker, rails and call bell', 'Mop floor with disinfectant', 'Make bed with fresh linen'],
  SPILL: ['Put up wet-floor sign', 'Absorb spill with spill kit', 'Disinfect area', 'Dispose waste in the right bin'],
  ISOLATION: ['Wear PPE', 'Discard all disposables', 'Disinfect every surface with hypochlorite', 'Bag linen as infected', 'Mop floor with hypochlorite', 'Remove PPE and wash hands'],
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const idParams = z.object({ id: z.uuid() });
export const typeParams = z.object({ type: z.enum(CLEANING_TYPES) });

export const listRequestsQuery = paginationQuery.extend({
  status: z.enum(STATUSES).optional(),
  // active: every status still on the board.
  active: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  cleaningType: z.enum(CLEANING_TYPES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  bedId: z.uuid().optional(),
  sort: sortQuery(['createdAt', 'priority', 'verifiedAt']),
});

// A bed, or a free-text area. Not both.
export const createRequestBody = z
  .object({
    bedId: z.uuid().nullish().transform((v) => v ?? null),
    area: optionalText(120),
    cleaningType: z.enum(CLEANING_TYPES),
    priority: z.enum(PRIORITIES).default('ROUTINE'),
    note: optionalText(300),
  })
  .refine((b) => Boolean(b.bedId) !== Boolean(b.area), { path: ['area'], message: 'Choose a bed or type the area, not both' });

export const assignBody = z.object({ version, staffId: z.uuid() });
export const versionBody = z.object({ version });
export const doneBody = z.object({
  version,
  // The checklist items ticked; every item must be ticked.
  checked: z.array(z.string().trim().min(1).max(200)).max(50),
  note: optionalText(300),
});
export const cancelBody = z.object({ version, reason: z.string().trim().min(2, 'Give the reason').max(300) });

export const checklistBody = z.object({
  // Omitted when the branch has no template of its own yet.
  version: version.optional(),
  items: z.array(z.string().trim().min(1).max(200)).min(1, 'Add at least one item').max(30),
});

export type ListRequestsQuery = z.infer<typeof listRequestsQuery>;
export type CreateRequestInput = z.infer<typeof createRequestBody>;
export type DoneInput = z.infer<typeof doneBody>;
export type ChecklistInput = z.infer<typeof checklistBody>;
