import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';
import { applyPackageCoverage, remainingIncludes } from './package-coverage.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../settings/index.ts', () => ({ settingsService: { pricedServices: vi.fn(async () => new Map()) } }));
vi.mock('./packages.repository.ts', () => ({
  packagesRepository: { findPackage: vi.fn(), findPackageByCode: vi.fn(async () => null), createPackage: vi.fn(), replaceServices: vi.fn(), findOpenDraft: vi.fn() },
}));
vi.mock('./billing.service.ts', async () => {
  const real = await vi.importActual<typeof import('./billing.service.ts')>('./billing.service.ts');
  return {
    ...real,
    billOrThrow: vi.fn(),
    saveDraftLines: vi.fn(async (_ctx: unknown, bill: object, lines: unknown[], data: object) => ({ ...bill, ...data, items: lines, totalMinor: 0 })),
    billingService: { billDetail: vi.fn(async (_ctx: unknown, bill: unknown) => bill) },
  };
});

const { packagesService } = await import('./packages.service.ts');
const billing = await import('./billing.service.ts');
const { packagesRepository: repo } = await import('./packages.repository.ts');
const ctx = makeCtx(['billing.bills.create', 'billing.packages.manage']);

const line = (serviceId: string | null, quantity: number, unitPriceMinor = 10_000) => ({ serviceId, quantity, unitPriceMinor, discountMinor: 0, taxMinor: 0, totalMinor: quantity * unitPriceMinor });
const withPackage = { packageId: 'pkg-1', packageIncludes: [{ serviceId: 'xray', quantity: 2 }], packageValidUntil: new Date(Date.now() + 86_400_000) };

beforeEach(() => vi.clearAllMocks());

describe('package coverage', () => {
  it('charges included services at zero up to the quantity, and bills the rest', () => {
    const out = applyPackageCoverage([line('xray', 3), line('cbc', 1)], withPackage);
    expect(out).toMatchObject([
      { serviceId: 'xray', quantity: 2, totalMinor: 0, includedInPackage: true },
      { serviceId: 'xray', quantity: 1, totalMinor: 10_000, includedInPackage: false },
      { serviceId: 'cbc', quantity: 1, totalMinor: 10_000, includedInPackage: false },
    ]);
  });

  it('covers nothing once the package has expired, or with no package', () => {
    expect(applyPackageCoverage([line('xray', 1)], { ...withPackage, packageValidUntil: new Date(Date.now() - 1000) })[0]).toMatchObject({ includedInPackage: false, totalMinor: 10_000 });
    expect(applyPackageCoverage([line('xray', 1)], { packageId: null, packageIncludes: null, packageValidUntil: null })[0]!.includedInPackage).toBe(false);
  });

  it('counts covered lines already on the bill', () => {
    expect(remainingIncludes(withPackage.packageIncludes, [{ serviceId: 'xray', quantity: 2, includedInPackage: true }])).toEqual([{ serviceId: 'xray', quantity: 0 }]);
  });
});

describe('packagesService', () => {
  const draft = { id: 'bill-1', patientId: 'patient-1', status: 'DRAFT', version: 2, packageId: null, totalMinor: 30_000, items: [{ ...line('xray', 1), code: 'XR', name: 'X-ray', category: 'IMAGING', hsnSac: null, taxName: null, taxRateBasisPoints: 0, includedInPackage: false }] };
  const pkg = { id: 'pkg-1', code: 'NDEL', name: 'Normal delivery', priceMinor: 2_500_000, taxName: null, taxRateBasisPoints: 0, validityDays: 3, isActive: true, services: [{ serviceId: 'xray', code: 'XR', name: 'X-ray', quantity: 1 }], version: 1 };

  it('applies a package: adds its line and zero-charges included lines', async () => {
    vi.mocked(billing.billOrThrow).mockResolvedValueOnce(draft as never);
    vi.mocked(repo.findPackage).mockResolvedValueOnce(pkg as never);
    await packagesService.applyPackage(ctx, 'bill-1', { packageId: 'pkg-1', version: 2 });
    const [, , lines, data] = vi.mocked(billing.saveDraftLines).mock.calls[0]!;
    expect(lines).toMatchObject([{ code: 'PKG-NDEL', totalMinor: 2_500_000 }, { serviceId: 'xray', totalMinor: 0, includedInPackage: true }]);
    expect(data).toMatchObject({ packageId: 'pkg-1', packageName: 'Normal delivery', packageIncludes: [{ serviceId: 'xray', quantity: 1 }] });
  });

  it('refuses a final bill and a stale version', async () => {
    vi.mocked(billing.billOrThrow).mockResolvedValueOnce({ ...draft, status: 'FINAL' } as never);
    await expect(packagesService.applyPackage(ctx, 'bill-1', { packageId: 'pkg-1', version: 2 })).rejects.toMatchObject({ code: 'BILL_NOT_DRAFT' });
    vi.mocked(billing.billOrThrow).mockResolvedValueOnce(draft as never);
    await expect(packagesService.applyPackage(ctx, 'bill-1', { packageId: 'pkg-1', version: 1 })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });
});
