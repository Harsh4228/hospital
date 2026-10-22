import { describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';
import { formatId, yearIn } from './id-formats.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', async () => {
  const actual = await vi.importActual<typeof import('../../audit/audit.service.ts')>('../../audit/audit.service.ts');
  return { auditService: { record: vi.fn() }, diffChanges: actual.diffChanges };
});
vi.mock('./settings.repository.ts', () => ({
  settingsRepository: {
    findHospital: vi.fn(),
    findDepartment: vi.fn(),
    findTax: vi.fn(),
    createService: vi.fn(),
    findIdSequence: vi.fn(),
    updateIdSequence: vi.fn(),
    takeNextValue: vi.fn(),
  },
}));

const { settingsService } = await import('./settings.service.ts');
const { settingsRepository: repo } = await import('./settings.repository.ts');

const ctx = makeCtx(['settings.masters.manage']);

describe('formatId', () => {
  it('includes the year when asked', () => {
    expect(formatId({ prefix: 'MRN', includeYear: true, padding: 6 }, 123, 2026)).toBe('MRN-2026-000123');
  });

  it('leaves the year out when asked', () => {
    expect(formatId({ prefix: 'BILL', includeYear: false, padding: 4 }, 7, 2026)).toBe('BILL-0007');
  });
});

describe('yearIn', () => {
  it("uses the hospital's time zone, not UTC", () => {
    // 31 Dec 2026 20:00 UTC is already 1 Jan 2027 in India.
    const at = new Date('2026-12-31T20:00:00Z');
    expect(yearIn('Asia/Kolkata', at)).toBe(2027);
    expect(yearIn('UTC', at)).toBe(2026);
  });
});

describe('settingsService.updateIdFormat', () => {
  it('never lets the next number go backwards', async () => {
    vi.mocked(repo.findIdSequence).mockResolvedValue({ id: 's1', key: 'patient_mrn', nextValue: 50, version: 1 } as never);
    await expect(settingsService.updateIdFormat(ctx, 'patient_mrn', { nextValue: 10, version: 1 })).rejects.toMatchObject({ code: 'ID_NUMBER_BACKWARDS' });
    expect(repo.updateIdSequence).not.toHaveBeenCalled();
  });

  it('rejects unknown sequence keys', async () => {
    await expect(settingsService.updateIdFormat(ctx, 'not_a_key', { padding: 5, version: 1 })).rejects.toMatchObject({ status: 404 });
  });
});

describe('optimistic locking', () => {
  it('refuses a save based on an old version', async () => {
    vi.mocked(repo.findIdSequence).mockResolvedValue({ id: 's1', key: 'patient_mrn', nextValue: 50, version: 3 } as never);
    await expect(settingsService.updateIdFormat(ctx, 'patient_mrn', { padding: 6, version: 2 })).rejects.toMatchObject({
      status: 409,
      code: 'STALE_RECORD',
      details: { currentVersion: 3 },
    });
    expect(repo.updateIdSequence).not.toHaveBeenCalled();
  });
});

describe('settingsService.nextId', () => {
  it('formats the number taken from the sequence', async () => {
    vi.mocked(repo.findHospital).mockResolvedValue({ id: 'h1', timezone: 'Asia/Kolkata' } as never);
    vi.mocked(repo.takeNextValue).mockResolvedValue({ value: 42, prefix: 'MRN', include_year: false, padding: 6 });

    await expect(settingsService.nextId(ctx, 'patient_mrn', {} as never)).resolves.toBe('MRN-000042');
  });

  it('explains what to do when the sequence is missing', async () => {
    vi.mocked(repo.findHospital).mockResolvedValue({ id: 'h1', timezone: 'Asia/Kolkata' } as never);
    vi.mocked(repo.takeNextValue).mockResolvedValue(null);

    await expect(settingsService.nextId(ctx, 'bill', {} as never)).rejects.toMatchObject({ code: 'ID_FORMAT_MISSING' });
  });
});

describe('settingsService.createService', () => {
  const input = { code: 'ECG', name: 'ECG', category: 'PROCEDURE' as const, departmentId: null, priceMinor: 30000, taxId: 'tax-1' };

  it('rejects an inactive tax', async () => {
    vi.mocked(repo.findTax).mockResolvedValue({ id: 'tax-1', isActive: false } as never);
    await expect(settingsService.createService(ctx, input)).rejects.toMatchObject({ code: 'INVALID_TAX' });
  });

  it('rejects a department from another branch', async () => {
    vi.mocked(repo.findDepartment).mockResolvedValue(null);
    await expect(settingsService.createService(ctx, { ...input, departmentId: 'dept-elsewhere', taxId: null })).rejects.toMatchObject({
      code: 'INVALID_DEPARTMENT',
    });
  });

  it('saves the price in minor units, scoped to the branch', async () => {
    vi.mocked(repo.findTax).mockResolvedValue({ id: 'tax-1', isActive: true } as never);
    vi.mocked(repo.createService).mockImplementation(async (data) => ({ id: 'svc-1', ...data }) as never);

    await settingsService.createService(ctx, input);

    expect(vi.mocked(repo.createService).mock.calls[0]![0]).toMatchObject({ priceMinor: 30000, branchId: ctx.user.branchId, createdBy: ctx.user.id });
  });
});

describe('updateHospitalBody', () => {
  it('accepts time zone aliases such as Asia/Kolkata, and rejects made-up zones', async () => {
    const { updateHospitalBody } = await import('./settings.schemas.ts');
    const zone = (timezone: string) => updateHospitalBody.shape.timezone.safeParse(timezone).success;
    expect(zone('Asia/Kolkata')).toBe(true);
    expect(zone('Asia/Calcutta')).toBe(true);
    expect(zone('UTC')).toBe(true);
    expect(zone('Mars/Olympus')).toBe(false);
  });
});
