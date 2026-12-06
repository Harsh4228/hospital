import { z } from 'zod';

const day = z.iso.date('Enter a date as YYYY-MM-DD');
export const MAX_RANGE_DAYS = 366;

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

// A range of whole days in the hospital's time zone, both ends included.
export const misRangeQuery = z
  .object({ from: day, to: day })
  .refine((q) => q.to >= q.from, { path: ['to'], message: 'The end date must be on or after the start date.' })
  .refine((q) => daysBetween(q.from, q.to) <= MAX_RANGE_DAYS, { path: ['to'], message: `Choose a range of at most ${MAX_RANGE_DAYS} days.` });

export type MisRangeQuery = z.infer<typeof misRangeQuery>;
