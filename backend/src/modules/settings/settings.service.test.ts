import { describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';
import { formatId, periodsAt, upcomingValue } from './id-formats.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', async () => {
  const actual = await vi.importActual<typeof import('../../audit/audit.service.ts')>('../../audit/audit.service.ts');
  return { auditService: { record: vi.fn() }, diffChanges: actual.diffChanges };
});
vi.mock('./settings.repository.ts', () => ({
  settingsRepository: {
    findHospital: vi.fn(),
    findPublicHospital: vi.fn(),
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

const OCT_2026 = { calendarYear: 2026, financialYear: 2026 };
const FEB_2027 = { calendarYear: 2027, financialYear: 2026 };

describe('formatId', () => {
  it('includes the calendar year when asked', () => {
    expect(formatId({ prefix: 'MRN', includeYear: true, padding: 6, resetRule: 'NEVER' }, 123, OCT_2026)).toBe('MRN-2026-000123');
  });

  it('shows the financial year in its short form', () => {
    expect(formatId({ prefix: 'BILL', includeYear: true, padding: 5, resetRule: 'FINANCIAL_YEAR' }, 42, FEB_2027)).toBe('BILL-26-27-00042');
  });

  it('leaves the year out when asked', () => {
    expect(formatId({ prefix: 'BILL', includeYear: false, padding: 4, resetRule: 'NEVER' }, 7, OCT_2026)).toBe('BILL-0007');
  });
});

describe('periodsAt', () => {
  it("uses the hospital's time zone, not UTC", () => {
    // 31 Dec 2026 20:00 UTC is already 1 Jan 2027 in India.
    const at = new Date('2026-12-31T20:00:00Z');
    expect(periodsAt('Asia/Kolkata', at).calendarYear).toBe(2027);
    expect(periodsAt('UTC', at).calendarYear).toBe(2026);
  });

  it('starts the financial year on 1 April', () => {
    expect(periodsAt('Asia/Kolkata', new Date('2027-03-31T12:00:00Z')).financialYear).toBe(2026);
    // 31 Mar 2027 19:00 UTC is 1 Apr 2027 00:30 in India.
    expect(periodsAt('Asia/Kolkata', new Date('2027-03-31T19:00:00Z')).financialYear).toBe(2027);
  });
});

describe('upcomingValue', () => {
  it('restarts at 1 when a new period has begun', () => {
    expect(upcomingValue({ resetRule: 'FINANCIAL_YEAR', currentPeriod: 2025, nextValue: 900 }, OCT_2026)).toBe(1);
    expect(upcomingValue({ resetRule: 'NEVER', currentPeriod: 2025, nextValue: 900 }, OCT_2026)).toBe(900);
  });

  it('keeps a starting number set before the first ID', () => {
    expect(upcomingValue({ resetRule: 'CALENDAR_YEAR', currentPeriod: null, nextValue: 500 }, OCT_2026)).toBe(500);
  });
});

const sequence = (overrides: Record<string, unknown> = {}) => ({
  id: 's1', key: 'patient_mrn', prefix: 'MRN', includeYear: true, padding: 6, resetRule: 'NEVER', nextValue: 50, lastIssuedAt: null, version: 1, ...overrides,
});

describe('settingsService.updateIdFormat', () => {
  it('never lets the next number go backwards', async () => {
    vi.mocked(repo.findIdSequence).mockResolvedValue(sequence() as never);
    await expect(settingsService.updateIdFormat(ctx, 'patient_mrn', { nextValue: 10, version: 1 })).rejects.toMatchObject({ code: 'ID_NUMBER_BACKWARDS' });
    expect(repo.updateIdSequence).not.toHaveBeenCalled();
  });

  it('rejects unknown sequence keys', async () => {
    await expect(settingsService.updateIdFormat(ctx, 'not_a_key', { padding: 5, version: 1 })).rejects.toMatchObject({ status: 404 });
  });

  it('locks the prefix and digits once an ID has been issued', async () => {
    vi.mocked(repo.findIdSequence).mockResolvedValue(sequence({ lastIssuedAt: new Date() }) as never);
    await expect(settingsService.updateIdFormat(ctx, 'patient_mrn', { prefix: 'UHID', padding: 8, version: 1 })).rejects.toMatchObject({
      code: 'ID_FORMAT_LOCKED',
      details: { fields: ['prefix', 'padding'] },
    });
  });

  it('never restarts MRNs', async () => {
    vi.mocked(repo.findIdSequence).mockResolvedValue(sequence() as never);
    await expect(settingsService.updateIdFormat(ctx, 'patient_mrn', { resetRule: 'CALENDAR_YEAR', version: 1 })).rejects.toMatchObject({ code: 'MRN_NEVER_RESETS' });
  });

  it('refuses numbering that restarts without the year, which would repeat IDs', async () => {
    vi.mocked(repo.findIdSequence).mockResolvedValue(sequence({ key: 'opd_visit', prefix: 'OPD' }) as never);
    await expect(settingsService.updateIdFormat(ctx, 'opd_visit', { resetRule: 'CALENDAR_YEAR', includeYear: false, version: 1 })).rejects.toMatchObject({
      code: 'ID_WOULD_REPEAT',
    });
  });

  it('keeps GST invoice numbers to 16 characters', async () => {
    vi.mocked(repo.findHospital).mockResolvedValue({ id: 'h1', timezone: 'Asia/Kolkata' } as never);
    vi.mocked(repo.findIdSequence).mockResolvedValue(sequence({ key: 'bill', prefix: 'BILL', padding: 5, resetRule: 'FINANCIAL_YEAR', nextValue: 1 }) as never);
    await expect(settingsService.updateIdFormat(ctx, 'bill', { prefix: 'INVOICE', version: 1 })).rejects.toMatchObject({ code: 'ID_TOO_LONG' });
  });
});

describe('optimistic locking', () => {
  it('refuses a save based on an old version', async () => {
    vi.mocked(repo.findIdSequence).mockResolvedValue(sequence({ version: 3 }) as never);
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
    vi.mocked(repo.takeNextValue).mockResolvedValue({ value: 42, prefix: 'MRN', include_year: false, padding: 6, reset_rule: 'NEVER' });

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

describe('settingsService.getPublicHospital', () => {
  it('returns the public profile and its active departments', async () => {
    vi.mocked(repo.findPublicHospital).mockResolvedValue({
      name: 'City Hospital',
      addressLine1: '1 MG Road',
      addressLine2: null,
      city: 'Pune',
      state: 'MH',
      postalCode: '411001',
      phone: '9876543210',
      email: null,
      website: null,
      departments: [{ name: 'General Medicine', kind: 'CLINICAL' }],
    } as never);
    const result = await settingsService.getPublicHospital();
    expect(result).toMatchObject({ name: 'City Hospital', departments: [{ name: 'General Medicine', kind: 'CLINICAL' }] });
  });

  it('is a 404 before the hospital is set up', async () => {
    vi.mocked(repo.findPublicHospital).mockResolvedValue(null);
    await expect(settingsService.getPublicHospital()).rejects.toMatchObject({ status: 404 });
  });
});
