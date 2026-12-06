import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';
import { cycleOutcome, issueBlock, loadBlock } from './lifecycle.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn(), recordMany: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    nextId: vi.fn(async () => 'CSSD-2026-000001'),
    getDepartment: vi.fn(async (_c: unknown, id: string) => ({ id, name: 'Main OT', isActive: true })),
    departmentNames: vi.fn(async () => new Map([['dept-ot', 'Main OT']])),
  },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));

const NOW = new Date('2026-12-06T04:30:00Z');
const DAY = 86_400_000;

function set(over: Record<string, unknown> = {}) {
  return {
    id: 'set-1', hospitalId: 'h', branchId: 'b', code: 'LAP-01', name: 'Laparotomy set', contents: [{ name: 'Scissors', quantity: 2 }],
    departmentId: null, sterileDays: 30, isActive: true, status: 'AVAILABLE', sterileUntil: new Date(NOW.getTime() + 10 * DAY), lastCycleId: 'cyc-1',
    issuedToDepartmentId: null, issuedAt: null, recalledAt: null, recallCycleId: null, version: 1, createdAt: NOW, updatedAt: NOW, createdBy: null, updatedBy: null, ...over,
  };
}

function cycle(over: Record<string, unknown> = {}) {
  return {
    id: 'cyc-1', hospitalId: 'h', branchId: 'b', cycleNumber: 'CSSD-2026-000001', sterilizerName: 'Autoclave 1', loadNumber: 'L-7', method: 'STEAM',
    status: 'IN_PROGRESS', startedAt: new Date(NOW.getTime() - 3_600_000), endedAt: null, chemicalResult: 'PENDING', biologicalResult: 'PENDING', note: null,
    failedAt: null, version: 1, createdAt: NOW, updatedAt: NOW, createdBy: null, updatedBy: null, sets: [{ set: set({ status: 'IN_CYCLE', sterileUntil: null }) }], ...over,
  };
}

vi.mock('./cssd.repository.ts', () => ({
  cssdRepository: {
    listSets: vi.fn(async () => ({ rows: [set()], total: 1 })),
    findSet: vi.fn(async () => set()),
    findSetByCode: vi.fn(async () => null),
    findSets: vi.fn(async (_b: string, ids: string[]) => ids.map((id) => set({ id, status: 'DIRTY', sterileUntil: null }))),
    createSet: vi.fn(async (d: Record<string, unknown>) => set(d)),
    updateSet: vi.fn(async (_id: string, d: Record<string, unknown>) => set(d)),
    moveSets: vi.fn(async (ids: string[]) => ids.length),
    setsOfCycle: vi.fn(async () => [set({ status: 'IN_CYCLE', sterileUntil: null })]),
    createIssue: vi.fn(),
    openIssue: vi.fn(async () => ({ id: 'iss-1', note: null })),
    closeIssue: vi.fn(),
    issuesOfSet: vi.fn(async () => []),
    createCycle: vi.fn(async (d: Record<string, unknown>) => cycle(d)),
    findCycle: vi.fn(async () => cycle()),
    updateCycle: vi.fn(async (_id: string, d: Record<string, unknown>) => cycle(d)),
    cycleNumbers: vi.fn(async () => new Map([['cyc-1', 'CSSD-2026-000001']])),
    listCycles: vi.fn(async () => ({ rows: [cycle()], total: 1 })),
  },
}));

const { cssdService } = await import('./cssd.service.ts');
const { cssdRepository: repo } = await import('./cssd.repository.ts');
const { auditService } = await import('../../audit/index.ts');
const { publish } = await import('../../common/events.ts');
const { settingsService } = await import('../settings/index.ts');

const ctx = makeCtx(['cssd.read', 'cssd.manage']);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('lifecycle rules', () => {
  it('loads only dirty, recalled or expired sets', () => {
    expect(loadBlock(set({ status: 'DIRTY' }) as never, NOW)).toBeNull();
    expect(loadBlock(set({ status: 'NEEDS_REPROCESSING' }) as never, NOW)).toBeNull();
    expect(loadBlock(set({ sterileUntil: new Date(NOW.getTime() - 1) }) as never, NOW)).toBeNull();
    expect(loadBlock(set() as never, NOW)).toMatch(/sterile/);
    expect(loadBlock(set({ status: 'ISSUED' }) as never, NOW)).toMatch(/department/);
    expect(loadBlock(set({ status: 'IN_CYCLE' }) as never, NOW)).toMatch(/cycle/);
    expect(loadBlock(set({ status: 'DIRTY', isActive: false }) as never, NOW)).toMatch(/not in use/);
  });

  it('issues only an in-date sterile set', () => {
    expect(issueBlock(set() as never, NOW)).toBeNull();
    expect(issueBlock(set({ sterileUntil: NOW }) as never, NOW)?.code).toBe('SET_EXPIRED');
    for (const status of ['DIRTY', 'ISSUED', 'IN_CYCLE', 'NEEDS_REPROCESSING']) expect(issueBlock(set({ status }) as never, NOW)?.code).toBe('INVALID_STATUS_CHANGE');
  });

  it('reads indicator results', () => {
    expect(cycleOutcome('PASS', 'PASS')).toBe('COMPLETED');
    expect(cycleOutcome('PASS', 'PENDING')).toBe('RELEASE');
    expect(cycleOutcome('PENDING', 'PASS')).toBe('WAIT');
    expect(cycleOutcome('PASS', 'FAIL')).toBe('FAILED');
    expect(cycleOutcome('FAIL', 'PENDING')).toBe('FAILED');
  });
});

describe('sets', () => {
  it('a new set starts dirty and is audited', async () => {
    await cssdService.createSet(ctx, { code: 'LAP-01', name: 'Laparotomy set', contents: [], departmentId: null, sterileDays: 30, isActive: true });
    expect(repo.createSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'DIRTY' }), expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'create', entity: 'cssd_set' }), expect.anything());
  });

  it('refuses a duplicate code', async () => {
    vi.mocked(repo.findSetByCode).mockResolvedValueOnce(set() as never);
    await expect(cssdService.createSet(ctx, { code: 'LAP-01', name: 'x set', contents: [], departmentId: null, sterileDays: 30, isActive: true })).rejects.toMatchObject({ status: 409 });
  });

  it('checks the version on edit', async () => {
    await expect(cssdService.updateSet(ctx, 'set-1', { version: 3, name: 'New' })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });
});

describe('issue and return', () => {
  it('issues a sterile set to a department and logs the issue with its cycle', async () => {
    const s = await cssdService.issueSet(ctx, 'set-1', { version: 1, departmentId: 'dept-ot', note: null });
    expect(repo.updateSet).toHaveBeenCalledWith('set-1', expect.objectContaining({ status: 'ISSUED', issuedToDepartmentId: 'dept-ot' }), 1, expect.anything());
    expect(repo.createIssue).toHaveBeenCalledWith(expect.objectContaining({ setId: 'set-1', departmentId: 'dept-ot', cycleId: 'cyc-1' }), expect.anything());
    expect(s.issuedTo).toEqual({ id: 'dept-ot', name: 'Main OT' });
  });

  it('cannot issue an expired set', async () => {
    vi.mocked(repo.findSet).mockResolvedValueOnce(set({ sterileUntil: new Date(NOW.getTime() - DAY) }) as never);
    await expect(cssdService.issueSet(ctx, 'set-1', { version: 1, departmentId: 'dept-ot', note: null })).rejects.toMatchObject({ code: 'SET_EXPIRED' });
    expect(repo.updateSet).not.toHaveBeenCalled();
  });

  it('cannot issue a dirty, issued or recalled set, or to an inactive department', async () => {
    for (const status of ['DIRTY', 'ISSUED', 'IN_CYCLE', 'NEEDS_REPROCESSING']) {
      vi.mocked(repo.findSet).mockResolvedValueOnce(set({ status }) as never);
      await expect(cssdService.issueSet(ctx, 'set-1', { version: 1, departmentId: 'dept-ot', note: null })).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
    }
    vi.mocked(settingsService.getDepartment).mockResolvedValueOnce({ id: 'd', name: 'Old', isActive: false } as never);
    await expect(cssdService.issueSet(ctx, 'set-1', { version: 1, departmentId: 'd', note: null })).rejects.toMatchObject({ code: 'DEPARTMENT_NOT_FOUND' });
  });

  it('a returned set is dirty and the issue is closed', async () => {
    vi.mocked(repo.findSet).mockResolvedValueOnce(set({ status: 'ISSUED', issuedToDepartmentId: 'dept-ot' }) as never);
    await cssdService.returnSet(ctx, 'set-1', { version: 1, note: null });
    expect(repo.updateSet).toHaveBeenCalledWith('set-1', expect.objectContaining({ status: 'DIRTY', issuedToDepartmentId: null, sterileUntil: null }), 1, expect.anything());
    expect(repo.closeIssue).toHaveBeenCalledWith('iss-1', expect.objectContaining({ returnedAt: NOW, returnedBy: ctx.user.id }), expect.anything());
  });

  it('a recalled set taken back stays "Needs reprocessing"', async () => {
    vi.mocked(repo.findSet).mockResolvedValueOnce(set({ status: 'NEEDS_REPROCESSING', issuedToDepartmentId: 'dept-ot' }) as never);
    await cssdService.returnSet(ctx, 'set-1', { version: 1, note: null });
    expect(repo.updateSet).toHaveBeenCalledWith('set-1', expect.objectContaining({ status: 'NEEDS_REPROCESSING', issuedToDepartmentId: null }), 1, expect.anything());
  });

  it('cannot take back a set that is not out', async () => {
    await expect(cssdService.returnSet(ctx, 'set-1', { version: 1, note: null })).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
  });
});

describe('cycles', () => {
  const load = (over: Record<string, unknown> = {}) => ({ sterilizerName: 'Autoclave 1', loadNumber: 'L-7', method: 'STEAM' as const, setIds: ['set-1', 'set-2'], note: null, ...over });

  it('starts a cycle numbered by settings and moves the sets into it', async () => {
    const c = await cssdService.createCycle(ctx, load());
    expect(settingsService.nextId).toHaveBeenCalledWith(ctx, 'cssd_cycle', expect.anything());
    expect(repo.moveSets).toHaveBeenCalledWith(['set-1', 'set-2'], expect.anything(), expect.objectContaining({ status: 'IN_CYCLE', lastCycleId: 'cyc-1' }), expect.anything());
    expect(c.cycleNumber).toBe('CSSD-2026-000001');
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'create', entity: 'cssd_cycle' }), expect.anything());
  });

  it('refuses a sterile in-date or issued set in a load', async () => {
    vi.mocked(repo.findSets).mockResolvedValueOnce([set()] as never);
    await expect(cssdService.createCycle(ctx, load({ setIds: ['set-1'] }))).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
    vi.mocked(repo.findSets).mockResolvedValueOnce([set({ status: 'NEEDS_REPROCESSING', issuedToDepartmentId: 'dept-ot' })] as never);
    await expect(cssdService.createCycle(ctx, load({ setIds: ['set-1'] }))).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
  });

  it('rolls back when a set was moved by someone else meanwhile', async () => {
    vi.mocked(repo.moveSets).mockResolvedValueOnce(1);
    await expect(cssdService.createCycle(ctx, load())).rejects.toMatchObject({ status: 409 });
  });

  it('a chemical pass releases the sets as sterile with their expiry', async () => {
    await cssdService.recordResults(ctx, 'cyc-1', { version: 1, chemicalResult: 'PASS', note: null });
    const end = NOW;
    expect(repo.moveSets).toHaveBeenCalledWith(['set-1'], expect.anything(), expect.objectContaining({ status: 'AVAILABLE', sterileUntil: new Date(end.getTime() + 30 * DAY) }), expect.anything());
    expect(repo.updateCycle).toHaveBeenCalledWith('cyc-1', expect.not.objectContaining({ status: expect.anything() }), 1, expect.anything());
  });

  it('both indicators passing completes the cycle', async () => {
    vi.mocked(repo.findCycle).mockResolvedValueOnce(cycle({ chemicalResult: 'PASS', endedAt: NOW }) as never);
    vi.mocked(repo.setsOfCycle).mockResolvedValueOnce([]);
    await cssdService.recordResults(ctx, 'cyc-1', { version: 1, biologicalResult: 'PASS', note: null });
    expect(repo.updateCycle).toHaveBeenCalledWith('cyc-1', expect.objectContaining({ status: 'COMPLETED' }), 1, expect.anything());
  });

  it('a failed indicator recalls every set of the load, issued ones too', async () => {
    vi.mocked(repo.findCycle).mockResolvedValueOnce(cycle({ chemicalResult: 'PASS', endedAt: NOW }) as never);
    vi.mocked(repo.setsOfCycle).mockResolvedValueOnce([
      set({ id: 'set-1', status: 'AVAILABLE' }),
      set({ id: 'set-2', code: 'LAP-02', status: 'ISSUED', issuedToDepartmentId: 'dept-ot' }),
    ] as never);
    await cssdService.recordResults(ctx, 'cyc-1', { version: 1, biologicalResult: 'FAIL', note: null });
    expect(repo.setsOfCycle).toHaveBeenCalledWith('cyc-1', ['IN_CYCLE', 'AVAILABLE', 'ISSUED'], expect.anything());
    expect(repo.moveSets).toHaveBeenCalledWith(['set-1', 'set-2'], expect.anything(), expect.objectContaining({ status: 'NEEDS_REPROCESSING', sterileUntil: null, recallCycleId: 'cyc-1' }), expect.anything());
    expect(repo.updateCycle).toHaveBeenCalledWith('cyc-1', expect.objectContaining({ status: 'FAILED', failedAt: NOW }), 1, expect.anything());
    expect(auditService.recordMany).toHaveBeenCalledWith(ctx, expect.arrayContaining([expect.objectContaining({ entityId: 'set-2', summary: expect.stringMatching(/issued/) })]), expect.anything());
    expect(publish).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({ name: 'CssdLoadRecalled', issuedSets: [{ setId: 'set-2', code: 'LAP-02', departmentId: 'dept-ot' }] }),
      expect.anything(),
    );
  });

  it('a chemical fail recalls the sets still in the cycle', async () => {
    await cssdService.recordResults(ctx, 'cyc-1', { version: 1, chemicalResult: 'FAIL', note: null });
    expect(repo.moveSets).toHaveBeenCalledWith(['set-1'], expect.anything(), expect.objectContaining({ status: 'NEEDS_REPROCESSING' }), expect.anything());
  });

  it('never changes a recorded result, nor a closed cycle', async () => {
    vi.mocked(repo.findCycle).mockResolvedValueOnce(cycle({ chemicalResult: 'PASS' }) as never);
    await expect(cssdService.recordResults(ctx, 'cyc-1', { version: 1, chemicalResult: 'FAIL', note: null })).rejects.toMatchObject({ code: 'INDICATOR_FINAL' });
    vi.mocked(repo.findCycle).mockResolvedValueOnce(cycle({ status: 'FAILED' }) as never);
    await expect(cssdService.recordResults(ctx, 'cyc-1', { version: 1, biologicalResult: 'PASS', note: null })).rejects.toMatchObject({ code: 'CYCLE_CLOSED' });
    await expect(cssdService.recordResults(ctx, 'cyc-1', { version: 9, chemicalResult: 'PASS', note: null })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });

  it('refuses an end before the start', async () => {
    await expect(cssdService.recordResults(ctx, 'cyc-1', { version: 1, endedAt: new Date(NOW.getTime() - 2 * 3_600_000), note: null })).rejects.toMatchObject({ code: 'END_BEFORE_START' });
  });

  it('flags recalled sets still at a department', async () => {
    vi.mocked(repo.findCycle).mockResolvedValueOnce(
      cycle({ status: 'FAILED', sets: [{ set: set({ status: 'NEEDS_REPROCESSING', issuedToDepartmentId: 'dept-ot', lastCycleId: 'cyc-1' }) }] }) as never,
    );
    const c = await cssdService.getCycle(ctx, 'cyc-1');
    expect(c.recalledAtDepartments).toBe(1);
    expect(c.sets[0]!.issuedTo).toEqual({ id: 'dept-ot', name: 'Main OT' });
  });
});
