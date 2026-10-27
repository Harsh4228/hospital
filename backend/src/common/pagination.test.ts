import { describe, expect, it } from 'vitest';
import { orderByFor, sortQuery, type SortDirection } from './pagination.ts';

const sort = sortQuery(['fullName', 'createdAt']);
type Order = { fullName?: SortDirection; createdAt?: SortDirection; id?: SortDirection };
const columns: Record<'fullName' | 'createdAt', (d: SortDirection) => Order> = {
  fullName: (d) => ({ fullName: d }),
  createdAt: (d) => ({ createdAt: d }),
};

describe('list sorting', () => {
  it('reads "name" as A to Z and "-name" as Z to A', () => {
    expect(sort.parse('fullName')).toEqual({ field: 'fullName', direction: 'asc' });
    expect(sort.parse('-createdAt')).toEqual({ field: 'createdAt', direction: 'desc' });
    expect(sort.parse(undefined)).toBeUndefined();
  });

  it('rejects columns the list does not allow', () => {
    expect(sort.safeParse('passwordHash').success).toBe(false);
    expect(sort.safeParse('--fullName').success).toBe(false);
  });

  it('keeps the usual order when no sort is asked for', () => {
    expect(orderByFor(undefined, columns, [{ createdAt: 'desc' }])).toEqual([{ createdAt: 'desc' }]);
  });

  it('ends a requested sort with the id, so pages never overlap', () => {
    expect(orderByFor({ field: 'fullName', direction: 'desc' }, columns, [])).toEqual([{ fullName: 'desc' }, { id: 'asc' }]);
  });
});
