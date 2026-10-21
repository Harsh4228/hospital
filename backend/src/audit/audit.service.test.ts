import { describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../test/context.ts';
import { mockDbModule } from '../test/mock-db.ts';

vi.mock('../database/client.ts', () => mockDbModule());
vi.mock('./audit.repository.ts', () => ({ auditRepository: { create: vi.fn(), list: vi.fn() } }));

const { auditService, diffChanges } = await import('./audit.service.ts');
const { auditRepository } = await import('./audit.repository.ts');

describe('diffChanges', () => {
  it('lists only the fields that changed', () => {
    const before = { name: 'OPD', isActive: true, updatedAt: new Date('2026-01-01') };
    const after = { name: 'OPD', isActive: false, updatedAt: new Date('2026-02-01') };
    expect(diffChanges(before, after, ['name', 'isActive'])).toEqual({ isActive: { from: true, to: false } });
  });

  it('returns null when nothing changed', () => {
    expect(diffChanges({ a: 1 }, { a: 1 }, ['a'])).toBeNull();
  });
});

describe('auditService.record', () => {
  it('stamps the acting user and request', async () => {
    const ctx = makeCtx();
    await auditService.record(ctx, { action: 'update', entity: 'tax', entityId: 't1' });

    expect(vi.mocked(auditRepository.create).mock.calls[0]![0]).toMatchObject({
      userId: ctx.user.id,
      userName: ctx.user.name,
      hospitalId: ctx.user.hospitalId,
      requestId: ctx.requestId,
      ip: ctx.ip,
    });
  });
});
