import { describe, expect, it } from 'vitest';
import { findPendingMigrations, listDiskMigrations } from './auto-migrate.ts';

describe('auto-migrate', () => {
  it('lists all committed Prisma migration folders sorted chronologically', () => {
    const migrations = listDiskMigrations();
    expect(migrations.length).toBeGreaterThan(0);
    expect(migrations[0]).toBe('20261021000000_init');
    expect([...migrations].sort()).toEqual(migrations);
  });

  it('detects pending migrations while ignoring rolled-back entries', () => {
    const disk = ['20261021000000_init', '20261022000000_second', '20261023000000_third'];
    const result = findPendingMigrations(disk, [
      { migration_name: '20261021000000_init', finished_at: new Date(), rolled_back_at: null },
      { migration_name: '20261022000000_second', finished_at: new Date(), rolled_back_at: new Date() },
    ]);

    expect(result.pending).toEqual(['20261022000000_second', '20261023000000_third']);
    expect(result.unfinished).toEqual([]);
  });

  it('reports unfinished migrations separately so prisma migrate deploy can inspect/resolve them', () => {
    const disk = ['20261021000000_init'];
    const result = findPendingMigrations(disk, [
      { migration_name: '20261021000000_init', finished_at: null, rolled_back_at: null },
    ]);

    expect(result.pending).toEqual(['20261021000000_init']);
    expect(result.unfinished).toEqual(['20261021000000_init']);
  });
});

