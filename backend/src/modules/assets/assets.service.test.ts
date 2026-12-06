import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../../common/file-storage.ts', () => ({ fileStorage: { put: vi.fn(), read: vi.fn() }, detectFileType: vi.fn(() => ({ mimeType: 'application/pdf', extension: 'pdf' })) }));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata' })),
    nextId: vi.fn(async (_ctx: unknown, key: string) => `${key}-1`),
    getDepartment: vi.fn(async () => ({ id: 'dept-1' })),
    departmentNames: vi.fn(async () => new Map([['dept-1', 'ICU']])),
  },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));

const NOW = new Date('2026-12-06T06:00:00Z');

function asset(overrides: Record<string, unknown> = {}) {
  return {
    id: 'asset-1',
    hospitalId: 'h',
    branchId: 'b',
    assetTag: 'AST-000001',
    name: 'Ventilator',
    category: 'MEDICAL_EQUIPMENT',
    make: null,
    model: null,
    serialNumber: null,
    departmentId: 'dept-1',
    location: null,
    supplier: null,
    purchaseDate: new Date('2024-12-06T00:00:00Z'),
    costPaise: 1_000_000_00,
    salvagePaise: 100_000_00,
    usefulLifeYears: 10,
    warrantyEndsOn: null,
    amcEndsOn: null,
    status: 'IN_USE',
    condemnedAt: null,
    condemnedBy: null,
    condemnReason: null,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

const ref = { id: 'asset-1', assetTag: 'AST-000001', name: 'Ventilator', status: 'IN_USE', departmentId: 'dept-1' };

function schedule(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pm-1',
    hospitalId: 'h',
    branchId: 'b',
    assetId: 'asset-1',
    title: 'Quarterly PM',
    frequencyDays: 90,
    nextDueOn: new Date('2026-12-01T00:00:00Z'),
    lastDoneOn: null,
    checklist: ['Filters', 'Alarms'],
    isActive: true,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: null,
    updatedBy: null,
    asset: ref,
    ...overrides,
  };
}

function breakdown(overrides: Record<string, unknown> = {}) {
  return {
    id: 'bd-1',
    hospitalId: 'h',
    branchId: 'b',
    assetId: 'asset-1',
    description: 'Alarm fails',
    status: 'OPEN',
    reportedAt: new Date(NOW.getTime() - 90 * 60_000),
    reportedBy: 'nurse-1',
    assignedTo: null,
    assignedAt: null,
    resolvedAt: null,
    resolvedBy: null,
    resolution: null,
    vendor: null,
    costPaise: 0,
    downtimeMinutes: null,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: null,
    updatedBy: null,
    asset: { ...ref, status: 'OUT_OF_ORDER' },
    ...overrides,
  };
}

vi.mock('./assets.repository.ts', () => ({
  assetsRepository: {
    createAsset: vi.fn(async (data: Record<string, unknown>) => asset(data)),
    findAsset: vi.fn(async () => asset()),
    updateAsset: vi.fn(async (_id: string, data: Record<string, unknown>) => asset(data)),
    listAssets: vi.fn(async () => ({ rows: [], total: 0 })),
    createSchedule: vi.fn(async () => ({ id: 'pm-1' })),
    findSchedule: vi.fn(async () => schedule()),
    updateSchedule: vi.fn(async (_id: string, data: Record<string, unknown>) => schedule(data)),
    listSchedulesOfAsset: vi.fn(async () => []),
    listDue: vi.fn(async () => ({ rows: [], total: 0 })),
    createVisit: vi.fn(),
    listVisitsOfAsset: vi.fn(async () => []),
    createBreakdown: vi.fn(async (data: Record<string, unknown>) => breakdown(data)),
    findBreakdown: vi.fn(async () => breakdown()),
    updateBreakdown: vi.fn(async (_id: string, data: Record<string, unknown>) => breakdown(data)),
    countUnresolved: vi.fn(async () => 0),
    listBreakdowns: vi.fn(async () => ({ rows: [], total: 0 })),
    createCalibration: vi.fn(async (data: Record<string, unknown>) => ({ id: 'cal-1', createdAt: NOW, storageKey: null, ...data })),
    findCalibration: vi.fn(),
    listCalibrationsOfAsset: vi.fn(async () => []),
  },
}));

const { assetsService, straightLineDepreciation, nextDueAfter } = await import('./assets.service.ts');
const { assetsRepository: repo } = await import('./assets.repository.ts');
const { auditService } = await import('../../audit/index.ts');
const { settingsService } = await import('../settings/index.ts');
const { fileStorage } = await import('../../common/file-storage.ts');

const staff = makeCtx(['assets.read', 'assets.manage', 'assets.report']);
const assetInput = {
  name: 'Ventilator',
  category: 'MEDICAL_EQUIPMENT' as const,
  make: null,
  model: null,
  serialNumber: null,
  departmentId: 'dept-1',
  location: null,
  supplier: null,
  purchaseDate: '2024-12-06',
  costPaise: 100_000_000,
  salvagePaise: 10_000_000,
  usefulLifeYears: 10,
  warrantyEndsOn: null,
  amcEndsOn: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('rules', () => {
  it('depreciates in a straight line down to the salvage value', () => {
    const d = straightLineDepreciation(asset() as never, '2026-12-06')!;
    expect(d.annualPaise).toBe(9_000_000);
    // 730 of 3650 days: a fifth of 9 crore paise.
    expect(d.accumulatedPaise).toBe(18_000_000);
    expect(d.bookValuePaise).toBe(82_000_000);
    expect(straightLineDepreciation(asset() as never, '2040-01-01')!.bookValuePaise).toBe(10_000_000);
    expect(straightLineDepreciation(asset({ usefulLifeYears: null }) as never, '2026-12-06')).toBeNull();
  });

  it('moves the next PM one frequency after the visit', () => {
    expect(nextDueAfter('2026-12-06', 90)).toBe('2027-03-06');
  });
});

describe('assets', () => {
  it('registers an asset with a tag from the asset_tag sequence, audited', async () => {
    const a = await assetsService.createAsset(staff, assetInput);
    expect(settingsService.nextId).toHaveBeenCalledWith(staff, 'asset_tag', expect.anything());
    expect(repo.createAsset).toHaveBeenCalledWith(expect.objectContaining({ assetTag: 'asset_tag-1', costPaise: 100_000_000 }), expect.anything());
    expect(a.department).toEqual({ id: 'dept-1', name: 'ICU' });
    expect(auditService.record).toHaveBeenCalledWith(staff, expect.objectContaining({ action: 'create', entity: 'asset' }), expect.anything());
  });

  it('refuses a future purchase date and an unknown department', async () => {
    await expect(assetsService.createAsset(staff, { ...assetInput, purchaseDate: '2027-01-01' })).rejects.toMatchObject({ code: 'INVALID_DATE' });
    vi.mocked(settingsService.getDepartment).mockResolvedValueOnce(null as never);
    await expect(assetsService.createAsset(staff, assetInput)).rejects.toMatchObject({ code: 'DEPARTMENT_NOT_FOUND' });
  });

  it('condemns with a reason, and then refuses edits; a stale version is refused', async () => {
    await assetsService.condemnAsset(staff, 'asset-1', 1, 'Beyond repair');
    expect(repo.updateAsset).toHaveBeenCalledWith('asset-1', expect.objectContaining({ status: 'CONDEMNED', condemnReason: 'Beyond repair' }), 1, expect.anything());
    vi.mocked(repo.findAsset).mockResolvedValueOnce(asset({ status: 'CONDEMNED' }) as never);
    await expect(assetsService.updateAsset(staff, 'asset-1', { ...assetInput, status: 'IN_USE', version: 1 })).rejects.toMatchObject({ code: 'ASSET_CONDEMNED' });
    await expect(assetsService.condemnAsset(staff, 'asset-1', 9, 'Old')).rejects.toMatchObject({ status: 409 });
  });
});

describe('preventive maintenance', () => {
  it('records a visit and moves the next due date', async () => {
    const s = await assetsService.recordVisit(staff, 'pm-1', { version: 1, doneOn: '2026-12-05', results: [{ item: 'Filters', ok: true }], vendor: null, costPaise: 50_000, notes: null });
    expect(repo.createVisit).toHaveBeenCalledWith(expect.objectContaining({ scheduleId: 'pm-1', costPaise: 50_000 }), expect.anything());
    expect(repo.updateSchedule).toHaveBeenCalledWith('pm-1', expect.objectContaining({ nextDueOn: new Date('2027-03-05T00:00:00Z'), lastDoneOn: new Date('2026-12-05T00:00:00Z') }), 1, expect.anything());
    expect(s.nextDueOn).toBe('2027-03-05');
  });

  it('refuses a visit in the future or on a switched-off schedule', async () => {
    await expect(assetsService.recordVisit(staff, 'pm-1', { version: 1, doneOn: '2026-12-07', results: [], vendor: null, costPaise: 0, notes: null })).rejects.toMatchObject({ code: 'INVALID_DATE' });
    vi.mocked(repo.findSchedule).mockResolvedValueOnce(schedule({ isActive: false }) as never);
    await expect(assetsService.recordVisit(staff, 'pm-1', { version: 1, doneOn: '2026-12-05', results: [], vendor: null, costPaise: 0, notes: null })).rejects.toMatchObject({ code: 'SCHEDULE_INACTIVE' });
  });

  it('lists what is due within the window and flags overdue ones', async () => {
    vi.mocked(repo.listDue).mockResolvedValueOnce({ rows: [schedule()], total: 1 } as never);
    const page = await assetsService.listDue(staff, { page: 1, pageSize: 25, withinDays: 7, search: undefined });
    expect(repo.listDue).toHaveBeenCalledWith(staff.user.branchId, new Date('2026-12-13T00:00:00Z'), expect.anything());
    expect(page.data[0]).toMatchObject({ overdue: true, daysUntilDue: -5 });
  });
});

describe('breakdowns', () => {
  it('reports a fault and marks a working asset out of order', async () => {
    await assetsService.reportBreakdown(staff, { assetId: 'asset-1', description: 'Alarm fails' });
    expect(repo.createBreakdown).toHaveBeenCalledWith(expect.objectContaining({ reportedBy: staff.user.id, description: 'Alarm fails' }), expect.anything());
    expect(repo.updateAsset).toHaveBeenCalledWith('asset-1', expect.objectContaining({ status: 'OUT_OF_ORDER' }), undefined, expect.anything());
  });

  it('resolves with the downtime and puts the asset back in use', async () => {
    const b = await assetsService.resolveBreakdown(staff, 'bd-1', { version: 1, resolution: 'Replaced sensor', vendor: 'MedServe', costPaise: 250_000 });
    expect(repo.updateBreakdown).toHaveBeenCalledWith('bd-1', expect.objectContaining({ status: 'RESOLVED', downtimeMinutes: 90, costPaise: 250_000 }), 1, expect.anything());
    expect(repo.updateAsset).toHaveBeenCalledWith('asset-1', expect.objectContaining({ status: 'IN_USE' }), undefined, expect.anything());
    expect(b.downtimeMinutes).toBe(90);
  });

  it('keeps the asset out while another ticket is open, and refuses resolving twice', async () => {
    vi.mocked(repo.countUnresolved).mockResolvedValueOnce(1);
    await assetsService.resolveBreakdown(staff, 'bd-1', { version: 1, resolution: 'Fixed', vendor: null, costPaise: 0 });
    expect(repo.updateAsset).not.toHaveBeenCalled();
    vi.mocked(repo.findBreakdown).mockResolvedValueOnce(breakdown({ status: 'RESOLVED' }) as never);
    await expect(assetsService.resolveBreakdown(staff, 'bd-1', { version: 1, resolution: 'Fixed', vendor: null, costPaise: 0 })).rejects.toMatchObject({ code: 'ALREADY_RESOLVED' });
  });
});

describe('calibration', () => {
  const input = { calibratedOn: '2026-12-01', dueOn: '2027-12-01', agency: 'NABL Lab', certificateNumber: 'C-1', result: 'PASS' as const, notes: null };

  it('stores the certificate and records the calibration', async () => {
    const c = await assetsService.recordCalibration(staff, 'asset-1', input, { buffer: Buffer.from('%PDF-1.4'), originalname: 'cert.pdf', size: 8 });
    expect(fileStorage.put).toHaveBeenCalledWith(expect.stringMatching(/^assets\/asset-1\/calibration\/.+\.pdf$/), expect.any(Buffer), 'application/pdf');
    expect(repo.createCalibration).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'cert.pdf', result: 'PASS' }), expect.anything());
    expect(c.certificate).toEqual({ fileName: 'cert.pdf', mimeType: 'application/pdf', sizeBytes: 8 });
  });

  it('is for medical equipment only, due after the calibration', async () => {
    await expect(assetsService.recordCalibration(staff, 'asset-1', { ...input, dueOn: '2026-11-01' }, undefined)).rejects.toMatchObject({ code: 'INVALID_DATE' });
    vi.mocked(repo.findAsset).mockResolvedValueOnce(asset({ category: 'FURNITURE' }) as never);
    await expect(assetsService.recordCalibration(staff, 'asset-1', input, undefined)).rejects.toMatchObject({ code: 'NOT_MEDICAL_EQUIPMENT' });
  });
});
