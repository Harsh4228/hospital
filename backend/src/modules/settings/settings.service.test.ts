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
    updateHospital: vi.fn(),
    findHospitalByLogoUrl: vi.fn(),
  },
}));
vi.mock('../../common/file-storage.ts', async () => {
  const actual = await vi.importActual<typeof import('../../common/file-storage.ts')>('../../common/file-storage.ts');
  return { detectFileType: actual.detectFileType, fileStorage: { put: vi.fn(), read: vi.fn() } };
});

const { settingsService } = await import('./settings.service.ts');
const { settingsRepository: repo } = await import('./settings.repository.ts');
const { fileStorage } = await import('../../common/file-storage.ts');
const { auditService } = await import('../../audit/index.ts');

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
  const input = { code: 'ECG', name: 'ECG', category: 'PROCEDURE' as const, departmentId: null, priceMinor: 30000, taxId: 'tax-1', hsnSac: '999312' };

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

    expect(vi.mocked(repo.createService).mock.calls[0]![0]).toMatchObject({ priceMinor: 30000, hsnSac: '999312', branchId: ctx.user.branchId, createdBy: ctx.user.id });
  });
});

describe('createServiceBody', () => {
  it('takes an HSN/SAC code of 4 to 8 digits, or none', async () => {
    const { createServiceBody } = await import('./settings.schemas.ts');
    const base = { code: 'ECG', name: 'ECG', category: 'PROCEDURE', priceMinor: 30000 };
    expect(createServiceBody.parse({ ...base, hsnSac: '999312' }).hsnSac).toBe('999312');
    expect(createServiceBody.parse(base).hsnSac).toBeNull();
    expect(createServiceBody.safeParse({ ...base, hsnSac: '12' }).success).toBe(false);
    expect(createServiceBody.safeParse({ ...base, hsnSac: '99A312' }).success).toBe(false);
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

describe('settingsService.uploadLogo', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200)]);
  const hospital = { id: 'h1', name: 'City Hospital', logoUrl: null, version: 3 };
  const logoCtx = makeCtx(['settings.hospital.update']);

  function setUp() {
    vi.clearAllMocks();
    vi.mocked(repo.findHospital).mockResolvedValue(hospital as never);
    vi.mocked(repo.updateHospital).mockImplementation(async (_id, data) => ({ ...hospital, ...data, version: 4 }) as never);
  }

  it('stores a PNG and points the profile at the public logo route, audited', async () => {
    setUp();
    const result = await settingsService.uploadLogo(logoCtx, { buffer: png, size: png.length });
    expect(result.logoUrl).toMatch(/^\/api\/v1\/public\/hospital\/logo\/[0-9a-f-]{36}\.png$/);
    const [key, data, type] = vi.mocked(fileStorage.put).mock.calls[0]!;
    expect(key).toBe(`hospital-logos/${result.logoUrl!.split('/').pop()}`);
    expect(data).toBe(png);
    expect(type).toBe('image/png');
    expect(auditService.record).toHaveBeenCalledWith(
      logoCtx,
      expect.objectContaining({ action: 'update', entity: 'hospital', entityId: 'h1', summary: 'Uploaded hospital logo', changes: expect.objectContaining({ logoUrl: expect.anything() }) }),
      expect.anything(),
    );
  });

  it('accepts a JPEG', async () => {
    setUp();
    const result = await settingsService.uploadLogo(logoCtx, { buffer: jpeg, size: jpeg.length });
    expect(result.logoUrl).toMatch(/\.jpg$/);
  });

  it('refuses a file that is not PNG or JPEG by its contents, whatever its name', async () => {
    setUp();
    const pdf = Buffer.from('%PDF-1.7 pretending to be logo.png');
    await expect(settingsService.uploadLogo(logoCtx, { buffer: pdf, size: pdf.length })).rejects.toMatchObject({ code: 'UNSUPPORTED_FILE_TYPE' });
    const text = Buffer.from('just some text, not an image at all');
    await expect(settingsService.uploadLogo(logoCtx, { buffer: text, size: text.length })).rejects.toMatchObject({ code: 'UNSUPPORTED_FILE_TYPE' });
    expect(fileStorage.put).not.toHaveBeenCalled();
    expect(repo.updateHospital).not.toHaveBeenCalled();
  });

  it('refuses a logo over 1 MB', async () => {
    setUp();
    const big = Buffer.concat([png, Buffer.alloc(1024 * 1024)]);
    await expect(settingsService.uploadLogo(logoCtx, { buffer: big, size: big.length })).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' });
    expect(fileStorage.put).not.toHaveBeenCalled();
  });

  it('asks for a file when none is sent', async () => {
    setUp();
    await expect(settingsService.uploadLogo(logoCtx, undefined)).rejects.toMatchObject({ code: 'FILE_REQUIRED' });
  });

  it('removes the logo, audited', async () => {
    setUp();
    vi.mocked(repo.findHospital).mockResolvedValue({ ...hospital, logoUrl: '/api/v1/public/hospital/logo/x.png' } as never);
    const result = await settingsService.removeLogo(logoCtx);
    expect(result.logoUrl).toBeNull();
    expect(auditService.record).toHaveBeenCalledWith(logoCtx, expect.objectContaining({ summary: 'Removed hospital logo' }), expect.anything());
  });
});

describe('settingsService.openLogo', () => {
  const file = '0193f7c2-6a1e-7b3d-9c4f-2e8a5d1b7c90.png';

  it('serves only a logo a hospital uses now', async () => {
    vi.mocked(repo.findHospitalByLogoUrl).mockResolvedValueOnce(null);
    await expect(settingsService.openLogo(file)).rejects.toMatchObject({ status: 404 });
    expect(repo.findHospitalByLogoUrl).toHaveBeenCalledWith(`/api/v1/public/hospital/logo/${file}`);
  });

  it('streams the stored file with its type', async () => {
    vi.mocked(repo.findHospitalByLogoUrl).mockResolvedValueOnce({ id: 'h1' });
    vi.mocked(fileStorage.read).mockResolvedValueOnce('stream' as never);
    await expect(settingsService.openLogo(file)).resolves.toEqual({ stream: 'stream', mimeType: 'image/png' });
    expect(fileStorage.read).toHaveBeenCalledWith(`hospital-logos/${file}`);
  });
});
