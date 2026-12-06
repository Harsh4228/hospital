import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';

export const PROBLEM_STATUSES = ['ACTIVE', 'RESOLVED'] as const;
export type ProblemStatus = (typeof PROBLEM_STATUSES)[number];

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const isoDay = z.iso.date({ error: 'Enter a date as YYYY-MM-DD' });
const optionalDay = isoDay.nullish().transform((v) => v ?? null);

export const patientParams = z.object({ patientId: z.uuid() });
export const problemParams = z.object({ patientId: z.uuid(), problemId: z.uuid() });

export const listProblemsQuery = paginationQuery.extend({
  status: z.enum(PROBLEM_STATUSES).optional(),
  sort: sortQuery(['onsetDate', 'title', 'createdAt']),
});

const problemFields = {
  title: z.string().trim().min(2, 'Enter the problem').max(200),
  icd10Code: optionalText(20),
  onsetDate: optionalDay,
  notes: optionalText(2000),
};

// A resolved problem needs the day it resolved; an active one has none.
const resolvedRule = <T extends { status: ProblemStatus; resolvedDate: string | null; onsetDate: string | null }>(b: T, ctx: z.RefinementCtx) => {
  if (b.status === 'RESOLVED' && !b.resolvedDate) ctx.addIssue({ code: 'custom', path: ['resolvedDate'], message: 'Enter the date it resolved' });
  if (b.status === 'RESOLVED' && b.resolvedDate && b.onsetDate && b.resolvedDate < b.onsetDate) {
    ctx.addIssue({ code: 'custom', path: ['resolvedDate'], message: 'It cannot resolve before it started' });
  }
};

export const createProblemBody = z
  .object({ ...problemFields, status: z.enum(PROBLEM_STATUSES).default('ACTIVE'), resolvedDate: optionalDay })
  .superRefine(resolvedRule);

export const updateProblemBody = z
  .object({ version, ...problemFields, status: z.enum(PROBLEM_STATUSES), resolvedDate: optionalDay })
  .superRefine(resolvedRule);

export const enteredInErrorBody = z.object({
  version,
  reason: z.string().trim().min(3, 'Give the reason').max(300),
});

export type ListProblemsQuery = z.infer<typeof listProblemsQuery>;
export type CreateProblemInput = z.infer<typeof createProblemBody>;
export type UpdateProblemInput = z.infer<typeof updateProblemBody>;
