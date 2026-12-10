import { businessRule, conflict, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { auditService, diffChanges } from '../../audit/index.ts';
import { settingsService } from '../settings/index.ts';
import { labRepository as repo } from './lab.repository.ts';
import { stamp, scope } from './lab-helpers.ts';
import type { CreateLabPackageInput, ListLabPackagesQuery, UpdateLabPackageInput } from './lab.schemas.ts';

async function assertPackageService(ctx: AuthedContext, serviceId: string, tx: Db) {
  const svc = (await settingsService.pricedServices(ctx, [serviceId], tx)).get(serviceId);
  if (!svc || !svc.isActive || svc.category !== 'LAB_TEST') {
    throw businessRule('INVALID_SERVICE', 'Pick an active lab service from the service master for the package price.');
  }
  if (await repo.findTestByServiceId(ctx.user.branchId, serviceId, tx)) {
    throw conflict('This service is already a single lab test. Add a separate service for the package.');
  }
}

async function assertPackageTests(ctx: AuthedContext, ids: string[], tx: Db) {
  const testIds = [...new Set(ids)];
  if (testIds.length < 2) throw businessRule('PACKAGE_TOO_SMALL', 'A package needs at least two different tests.');
  const tests = await repo.findTestsByIds(ctx.user.branchId, testIds, tx);
  if (tests.length !== testIds.length) throw notFound('One or more selected lab tests');
  if (tests.some((t) => !t.isActive)) throw businessRule('TEST_INACTIVE', 'One of the selected lab tests is no longer offered.');
  return testIds;
}

type PackageRow = NonNullable<Awaited<ReturnType<typeof repo.findPackageById>>>;

async function packageViews(ctx: AuthedContext, rows: PackageRow[], db: Db = prisma) {
  const testIds = [...new Set(rows.flatMap((r) => r.tests.map((t) => t.testId)))];
  const tests = await repo.findTestsByIds(ctx.user.branchId, testIds, db);
  const testById = new Map(tests.map((t) => [t.id, t]));
  const services = await settingsService.pricedServices(ctx, [...rows.map((r) => r.serviceId), ...tests.map((t) => t.serviceId)], db);

  return rows.map((row) => {
    const svc = services.get(row.serviceId);
    const items = row.tests.map((pt) => {
      const t = testById.get(pt.testId);
      const ts = t ? services.get(t.serviceId) : undefined;
      return {
        testId: pt.testId,
        code: ts?.code ?? 'UNKNOWN',
        name: ts?.name ?? 'Unknown test',
        sampleType: t?.sampleType ?? 'OTHER',
        priceMinor: ts?.priceMinor ?? 0,
        isActive: Boolean(t?.isActive),
      };
    });
    return {
      id: row.id,
      serviceId: row.serviceId,
      code: svc?.code ?? 'UNKNOWN',
      name: svc?.name ?? 'Unknown package',
      priceMinor: svc?.priceMinor ?? 0,
      // What the tests would cost one by one, to show the saving.
      testsTotalMinor: items.reduce((sum, i) => sum + i.priceMinor, 0),
      description: row.description,
      isActive: row.isActive,
      testCount: items.length,
      version: row.version,
      tests: items,
    };
  });
}

export const labPackagesService = {
  async listPackages(ctx: AuthedContext, query: ListLabPackagesQuery) {
    let matchingServiceIds: string[] | undefined;
    if (query.search) {
      const services = await prisma.serviceItem.findMany({
        where: {
          branchId: ctx.user.branchId,
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { code: { contains: query.search, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
      });
      matchingServiceIds = services.map((s) => s.id);
    }
    const { rows, total } = await repo.listPackages(ctx.user.branchId, query, matchingServiceIds);
    const data = await packageViews(ctx, rows);
    return toPage(data, total, query);
  },

  async getPackage(ctx: AuthedContext, id: string, db: Db = prisma) {
    const pkg = await repo.findPackageById(ctx.user.branchId, id, db);
    if (!pkg) throw notFound('Lab package');
    const [view] = await packageViews(ctx, [pkg], db);
    return view;
  },

  async createPackage(ctx: AuthedContext, input: CreateLabPackageInput) {
    return prisma.$transaction(async (tx) => {
      await assertPackageService(ctx, input.serviceId, tx);
      if (await repo.findPackageByServiceId(ctx.user.branchId, input.serviceId, tx)) {
        throw conflict('A lab package already uses this service.');
      }
      const testIds = await assertPackageTests(ctx, input.testIds, tx);

      const pkg = await repo.createPackage(
        { ...scope(ctx), ...stamp(ctx), serviceId: input.serviceId, description: input.description, isActive: input.isActive },
        tx,
      );
      await repo.replacePackageTests(pkg.id, ctx.user.hospitalId, ctx.user.branchId, ctx.user.id, testIds, tx);
      await auditService.record(
        ctx,
        { action: 'create', entity: 'lab_package', entityId: pkg.id, summary: `Created lab package for service ${input.serviceId} with ${testIds.length} tests` },
        tx,
      );
      return labPackagesService.getPackage(ctx, pkg.id, tx);
    });
  },

  async updatePackage(ctx: AuthedContext, id: string, input: UpdateLabPackageInput) {
    return prisma.$transaction(async (tx) => {
      const before = await repo.findPackageById(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Lab package');
      assertVersion('lab package', before, input.version);
      const testIds = input.testIds ? await assertPackageTests(ctx, input.testIds, tx) : undefined;

      await repo.updatePackage(id, { description: input.description, isActive: input.isActive, updatedBy: ctx.user.id }, input.version, tx);
      if (testIds) await repo.replacePackageTests(id, ctx.user.hospitalId, ctx.user.branchId, ctx.user.id, testIds, tx);

      const after = {
        description: input.description !== undefined ? input.description : before.description,
        isActive: input.isActive ?? before.isActive,
        testIds: (testIds ?? before.tests.map((t) => t.testId)).join(','),
      };
      const changes = diffChanges(
        { description: before.description, isActive: before.isActive, testIds: before.tests.map((t) => t.testId).join(',') },
        after,
        ['description', 'isActive', 'testIds'],
      );
      await auditService.record(ctx, { action: 'update', entity: 'lab_package', entityId: id, summary: `Updated lab package ${id}`, changes }, tx);
      return labPackagesService.getPackage(ctx, id, tx);
    });
  },
};
