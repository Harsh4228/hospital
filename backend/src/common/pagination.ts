import { z } from 'zod';

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => value || undefined),
});

export type PaginationQuery = z.infer<typeof paginationQuery>;

export interface Page<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number };
}

export function skipTake({ page, pageSize }: { page: number; pageSize: number }) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

export function toPage<T>(data: T[], total: number, { page, pageSize }: { page: number; pageSize: number }): Page<T> {
  return { data, meta: { page, pageSize, total } };
}

// ---- Sorting -------------------------------------------------------------------------------

export type SortDirection = 'asc' | 'desc';

export interface Sort<F extends string> {
  field: F;
  direction: SortDirection;
}

// `?sort=fullName` sorts A to Z, `?sort=-fullName` Z to A. Each list names the columns it may be
// sorted by; anything else is a 400, so no query can order by an unindexed or private column.
export function sortQuery<const F extends string>(fields: readonly [F, ...F[]]) {
  const values = fields.flatMap((field) => [field, `-${field}`]) as [string, ...string[]];
  return z
    .enum(values)
    .optional()
    .transform((value): Sort<F> | undefined =>
      value ? { field: (value.startsWith('-') ? value.slice(1) : value) as F, direction: value.startsWith('-') ? 'desc' : 'asc' } : undefined,
    );
}

// Prisma `orderBy` for the requested sort, or the list's usual order. A requested sort ends with
// the id, so rows with equal values keep a fixed order and never repeat across pages.
export function orderByFor<F extends string, O extends object>(
  sort: Sort<F> | undefined,
  columns: Record<F, (direction: SortDirection) => O>,
  fallback: O[],
): O[] {
  return sort ? [columns[sort.field](sort.direction), { id: 'asc' } as O] : fallback;
}

// Query-string booleans arrive as "true" / "false".
export const booleanQuery = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional();
