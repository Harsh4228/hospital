import { z } from 'zod';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';

const day = z.iso.date('Enter a date as YYYY-MM-DD');
const MAX_RANGE_DAYS = 366;

const daysBetween = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

export const dailySummaryQuery = z.object({
  date: day.optional(),
});

// A range of whole days in the hospital's time zone, both ends included.
export const rangeQuery = z
  .object({ from: day, to: day })
  .refine((q) => q.to >= q.from, { path: ['to'], message: 'The end date must be on or after the start date.' })
  .refine((q) => daysBetween(q.from, q.to) <= MAX_RANGE_DAYS, { path: ['to'], message: `Choose a range of at most ${MAX_RANGE_DAYS} days.` });

const duesFilters = {
  from: day.optional(),
  to: day.optional(),
};

export const pendingDuesQuery = paginationQuery.extend({
  sort: sortQuery(['dueMinor', 'finalisedAt', 'billNumber']),
  ...duesFilters,
});

export const pendingDuesExportQuery = z.object({
  search: paginationQuery.shape.search,
  ...duesFilters,
});

export type DailySummaryQuery = z.infer<typeof dailySummaryQuery>;
export type RangeQuery = z.infer<typeof rangeQuery>;
export type PendingDuesQuery = z.infer<typeof pendingDuesQuery>;
export type PendingDuesExportQuery = z.infer<typeof pendingDuesExportQuery>;
