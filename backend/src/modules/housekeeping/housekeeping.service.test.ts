import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../staff/index.ts', () => ({ staffService: { names: vi.fn(async (_c: unknown, ids: string[]) => new Map(ids.map((id) => [id, 'Sunita Devi']))) } }));
vi.mock('../beds/index.ts', () => ({
  bedsService: {
    bedsBriefs: vi.fn(async () => new Map([['bed-1', { id: 'bed-1', code: 'W1-01', status: 'CLEANING', wardName: 'General ward' }]])),
    updateStatus: vi.fn(async () => ({})),
  },
}));

const NOW = new Date('2026-12-06T06:00:00Z');

function request(overrides: Record<string, unknown> = {}) {
  return {
    id: 'hk-1',
    hospitalId: 'h',
    branchId: 'b',
    cleaningType: 'DISCHARGE',
    priority: 'URGENT',
    status: 'OPEN',
    bedId: 'bed-1',
    bedCode: 'W1-01',
    area: 'General ward',
    note: null,
    admissionId: null,
    checklist: [{ item: 'Strip linen', done: false }, { item: 'Mop floor', done: false }],
    assignedStaffId: null,
    assignedAt: null,
    startedAt: null,
    doneAt: null,
    doneNote: null,
    verifiedAt: null,
    verifiedBy: null,
    cancelledAt: null,
    cancelReason: null,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

vi.mock('./housekeeping.repository.ts', () => ({
  housekeepingRepository: {
    createRequest: vi.fn(async (data: Record<string, unknown>) => request(data)),
    findRequest: vi.fn(async () => request()),
    findActiveForBed: vi.fn(async () => null),
    updateRequest: vi.fn(async (_id: string, data: Record<string, unknown>) => request(data)),
    listRequests: vi.fn(async () => ({ rows: [], total: 0 })),
    listActive: vi.fn(async () => []),
    listVerifiedSince: vi.fn(async () => []),
    listTemplates: vi.fn(async () => []),
    findTemplate: vi.fn(async () => null),
    createTemplate: vi.fn(),
    updateTemplate: vi.fn(),
  },
}));

const { housekeepingService: svc, turnaroundMinutes } = await import('./housekeeping.service.ts');
const { housekeepingRepository: repo } = await import('./housekeeping.repository.ts');
const { bedsService } = await import('../beds/index.ts');
const ctx = makeCtx(['housekeeping.manage']);

beforeEach(() => vi.clearAllMocks());

describe('housekeepingService', () => {
  it('raises a bed request with the ward as area and the default checklist', async () => {
    const r = await svc.createRequest(ctx, { bedId: 'bed-1', area: null, cleaningType: 'DISCHARGE', priority: 'URGENT', note: null });
    const data = vi.mocked(repo.createRequest).mock.calls[0]![0] as Record<string, unknown>;
    expect(data).toMatchObject({ bedCode: 'W1-01', area: 'General ward' });
    expect((data.checklist as unknown[]).length).toBeGreaterThan(0);
    expect(r.bed).toEqual({ id: 'bed-1', code: 'W1-01' });
  });

  it('refuses a second request for a bed already on the board', async () => {
    vi.mocked(repo.findActiveForBed).mockResolvedValueOnce(request() as never);
    await expect(svc.createRequest(ctx, { bedId: 'bed-1', area: null, cleaningType: 'ROUTINE', priority: 'ROUTINE', note: null })).rejects.toMatchObject({ code: 'ALREADY_REQUESTED' });
  });

  it('skips the discharge clean when the bed already has a request', async () => {
    vi.mocked(repo.findActiveForBed).mockResolvedValueOnce(request() as never);
    expect(await svc.requestDischargeClean(ctx, { bedId: 'bed-1', admissionId: 'adm-1' }, {} as never)).toBeNull();
    expect(repo.createRequest).not.toHaveBeenCalled();
  });

  it('refuses a stale version', async () => {
    await expect(svc.assign(ctx, 'hk-1', 9, 'staff-1')).rejects.toMatchObject({ status: 409 });
  });

  it('only starts an assigned request', async () => {
    await expect(svc.start(ctx, 'hk-1', 1)).rejects.toMatchObject({ code: 'INVALID_STATUS' });
  });

  it('needs every checklist item ticked to mark done', async () => {
    vi.mocked(repo.findRequest).mockResolvedValue(request({ status: 'IN_PROGRESS' }) as never);
    await expect(svc.markDone(ctx, 'hk-1', { version: 1, checked: ['Strip linen'], note: null })).rejects.toMatchObject({ code: 'CHECKLIST_INCOMPLETE' });
    await svc.markDone(ctx, 'hk-1', { version: 1, checked: ['Strip linen', 'Mop floor'], note: null });
    expect(repo.updateRequest).toHaveBeenCalledWith('hk-1', expect.objectContaining({ status: 'DONE', checklist: [{ item: 'Strip linen', done: true }, { item: 'Mop floor', done: true }] }), 1, expect.anything());
  });

  it('frees a bed under cleaning when verified', async () => {
    vi.mocked(repo.findRequest).mockResolvedValue(request({ status: 'DONE' }) as never);
    vi.mocked(repo.updateRequest).mockResolvedValueOnce(request({ status: 'VERIFIED', verifiedAt: new Date(NOW.getTime() + 45 * 60_000) }) as never);
    const r = await svc.verify(ctx, 'hk-1', 1);
    expect(bedsService.updateStatus).toHaveBeenCalledWith(ctx, 'bed-1', { status: 'FREE', notes: null });
    expect(r.bedFreed).toBe(true);
    expect(r.turnaroundMinutes).toBe(45);
  });

  it('cannot cancel a finished cleaning', async () => {
    vi.mocked(repo.findRequest).mockResolvedValue(request({ status: 'DONE' }) as never);
    await expect(svc.cancel(ctx, 'hk-1', 1, 'Not needed')).rejects.toMatchObject({ code: 'INVALID_STATUS' });
  });

  it('works out turnaround from request to verification', () => {
    expect(turnaroundMinutes({ createdAt: NOW, verifiedAt: null })).toBeNull();
    expect(turnaroundMinutes({ createdAt: NOW, verifiedAt: new Date(NOW.getTime() + 90 * 60_000) })).toBe(90);
  });
});
