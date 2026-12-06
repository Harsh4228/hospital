import { auditService } from '../../audit/index.ts';
import { businessRule, conflict, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { BillingPackage, BillingPackageService } from '../../database/generated/client.ts';
import { settingsService } from '../settings/index.ts';
import { billingService, billOrThrow, coverLines, keptLine, priceLine, saveDraftLines, type SavedLine } from './billing.service.ts';
import type { ApplyPackageInput, ListPackagesQuery, PackageInput, RemovePackageInput, UpdatePackageInput } from './billing.schemas.ts';
import { packagesRepository as repo } from './packages.repository.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const rupees = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const DAY_MS = 24 * 60 * 60 * 1000;
// The bill line that carries the package price.
export const PACKAGE_LINE_CATEGORY = 'PROCEDURE';
const packageLineCode = (code: string) => `PKG-${code}`;

type PackageRow = BillingPackage & { services: BillingPackageService[] };

function toPackage(p: PackageRow) {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    priceMinor: p.priceMinor,
    taxName: p.taxName,
    taxRateBasisPoints: p.taxRateBasisPoints,
    validityDays: p.validityDays,
    exclusions: p.exclusions,
    isActive: p.isActive,
    services: p.services.map((s) => ({ serviceId: s.serviceId, code: s.code, name: s.name, quantity: s.quantity })),
    version: p.version,
  };
}

async function packageOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const p = await repo.findPackage(ctx.user.branchId, id, db);
  if (!p) throw notFound('Package');
  return p;
}

// The included services, checked against the service master, with code and name copied.
async function serviceRows(ctx: AuthedContext, packageId: string, services: { serviceId: string; quantity: number }[], db: Db) {
  const ids = [...new Set(services.map((s) => s.serviceId))];
  if (ids.length !== services.length) throw businessRule('DUPLICATE_SERVICE', 'A service is listed twice.');
  const master = await settingsService.pricedServices(ctx, ids, db);
  return services.map((s) => {
    const m = master.get(s.serviceId);
    if (!m || !m.isActive) throw businessRule('INVALID_SERVICE', 'One of the services is not in the service master or is no longer in use.');
    return { ...scope(ctx), ...stamp(ctx), packageId, serviceId: s.serviceId, code: m.code, name: m.name, quantity: s.quantity };
  });
}

function assertDraft(bill: { status: string }) {
  if (bill.status !== 'DRAFT') throw businessRule('BILL_NOT_DRAFT', 'A package can be applied to or removed from a draft bill only.');
}

export const packagesService = {
  async listPackages(ctx: AuthedContext, query: ListPackagesQuery) {
    const { rows, total } = await repo.listPackages(ctx.user.branchId, query);
    return toPage(rows.map(toPackage), total, query);
  },

  async getPackage(ctx: AuthedContext, id: string) {
    return toPackage(await packageOrThrow(ctx, id));
  },

  async createPackage(ctx: AuthedContext, input: PackageInput) {
    return prisma.$transaction(async (tx) => {
      if (await repo.findPackageByCode(ctx.user.branchId, input.code, tx)) throw conflict(`A package with code ${input.code} already exists.`);
      const { services, ...fields } = input;
      const created = await repo.createPackage({ ...scope(ctx), ...stamp(ctx), ...fields }, tx);
      await repo.replaceServices(created.id, await serviceRows(ctx, created.id, services, tx), tx);
      const p = await packageOrThrow(ctx, created.id, tx);
      await auditService.record(ctx, { action: 'create', entity: 'billing_package', entityId: p.id, summary: `Created package ${p.name} (${p.code}) at ${rupees(p.priceMinor)}` }, tx);
      return toPackage(p);
    });
  },

  // Changes apply to bills the package is applied to from now on; applied bills keep their copy.
  async updatePackage(ctx: AuthedContext, id: string, input: UpdatePackageInput) {
    return prisma.$transaction(async (tx) => {
      const before = await packageOrThrow(ctx, id, tx);
      const { version, services, ...fields } = input;
      assertVersion('package', before, version);
      if (services) await repo.replaceServices(id, await serviceRows(ctx, id, services, tx), tx);
      const after = await repo.updatePackage(id, { ...fields, updatedBy: ctx.user.id }, version, tx);
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const key of ['name', 'priceMinor', 'taxRateBasisPoints', 'validityDays', 'isActive'] as const) {
        if (fields[key] !== undefined && fields[key] !== before[key]) changes[key] = { from: before[key], to: fields[key] };
      }
      await auditService.record(
        ctx,
        { action: 'update', entity: 'billing_package', entityId: id, summary: after.isActive ? `Changed package ${after.name}` : `Switched off package ${after.name}`, changes: Object.keys(changes).length > 0 ? changes : null },
        tx,
      );
      return toPackage(after);
    });
  },

  // Applies a package to a draft bill: copies what it includes onto the bill, adds one line at
  // the package price, and re-prices the bill so included services go in at zero.
  async applyPackage(ctx: AuthedContext, billId: string, input: ApplyPackageInput) {
    return prisma.$transaction(async (tx) => {
      const bill = await billOrThrow(ctx, billId, tx);
      assertVersion('bill', bill, input.version);
      assertDraft(bill);
      if (bill.packageId) throw businessRule('PACKAGE_ALREADY_APPLIED', `Package ${bill.packageName} is already on this bill. Remove it first.`);
      const pkg = await packageOrThrow(ctx, input.packageId, tx);
      if (!pkg.isActive) throw businessRule('PACKAGE_INACTIVE', 'This package is switched off.');
      const includes = pkg.services.map((s) => ({ serviceId: s.serviceId, quantity: s.quantity }));
      const snapshot = { packageId: pkg.id, packageName: pkg.name, packageIncludes: includes, packageValidUntil: new Date(Date.now() + pkg.validityDays * DAY_MS) };
      const packageLine: SavedLine = {
        ...priceLine({ id: null, code: packageLineCode(pkg.code), name: `Package: ${pkg.name}`, category: PACKAGE_LINE_CATEGORY, priceMinor: pkg.priceMinor, tax: pkg.taxRateBasisPoints > 0 ? { name: pkg.taxName ?? 'Tax', rateBasisPoints: pkg.taxRateBasisPoints } : null }, 1, 0),
        includedInPackage: false,
      };
      // Existing lines at their own price (a discount on a covered line is dropped).
      const covered = coverLines(snapshot, bill.items.map(keptLine));
      const after = await saveDraftLines(ctx, bill, [packageLine, ...covered], snapshot, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'bill', entityId: billId, patientId: bill.patientId, summary: `Applied package ${pkg.name} (${rupees(pkg.priceMinor)}); the draft bill is now ${rupees(after.totalMinor)}`, changes: { totalMinor: { from: bill.totalMinor, to: after.totalMinor } } },
        tx,
      );
      return billingService.billDetail(ctx, after, tx);
    });
  },

  // Takes the package off a draft: drops its line and bills every covered service normally again.
  async removePackage(ctx: AuthedContext, billId: string, input: RemovePackageInput) {
    return prisma.$transaction(async (tx) => {
      const bill = await billOrThrow(ctx, billId, tx);
      assertVersion('bill', bill, input.version);
      assertDraft(bill);
      if (!bill.packageId) throw businessRule('NO_PACKAGE', 'This bill has no package.');
      const pkgCode = (await repo.findPackage(ctx.user.branchId, bill.packageId, tx))?.code;
      const kept = bill.items.filter((i) => !(i.serviceId === null && pkgCode && i.code === packageLineCode(pkgCode)));
      // Covered lines go back to the service master price (or the bill's tariff).
      const coveredIds = kept.filter((i) => i.includedInPackage && i.serviceId).map((i) => i.serviceId!);
      const master = await settingsService.pricedServices(ctx, coveredIds, tx);
      const lines: SavedLine[] = kept.map((i) => {
        if (!i.includedInPackage || !i.serviceId) return keptLine(i);
        const m = master.get(i.serviceId);
        if (!m) return { ...keptLine(i), includedInPackage: false };
        return { ...priceLine(m, i.quantity, 0), includedInPackage: false };
      });
      const after = await saveDraftLines(ctx, bill, lines, { packageId: null, packageName: null, packageIncludes: undefined, packageValidUntil: null }, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'bill', entityId: billId, patientId: bill.patientId, summary: `Removed package ${bill.packageName} from the draft bill; it is now ${rupees(after.totalMinor)}`, changes: { totalMinor: { from: bill.totalMinor, to: after.totalMinor } } },
        tx,
      );
      return billingService.billDetail(ctx, after, tx);
    });
  },
};
