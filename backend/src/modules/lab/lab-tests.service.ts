import { businessRule, conflict, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { auditService, diffChanges } from '../../audit/index.ts';
import { settingsService } from '../settings/index.ts';
import { labRepository as repo } from './lab.repository.ts';
import { stamp, scope } from './lab-helpers.ts';
import type { CreateLabTestInput, ListLabTestsQuery, UpdateLabTestInput } from './lab.schemas.ts';

export const labTestsService = {
  async listTests(ctx: AuthedContext, query: ListLabTestsQuery) {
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

    const { rows, total } = await repo.listTests(ctx.user.branchId, query, matchingServiceIds);
    const serviceIds = rows.map((r) => r.serviceId);
    const services = await settingsService.pricedServices(ctx, serviceIds);

    const data = rows.map((row) => {
      const svc = services.get(row.serviceId);
      return {
        id: row.id,
        serviceId: row.serviceId,
        code: svc?.code ?? 'UNKNOWN',
        name: svc?.name ?? 'Unknown test',
        category: svc?.category ?? 'LAB_TEST',
        basePrice: svc ? svc.priceMinor / 100 : 0,
        sampleType: row.sampleType,
        turnaroundHours: row.turnaroundHours,
        isActive: row.isActive,
        parameterCount: row._count.parameters,
      };
    });

    return toPage(data, total, query);
  },

  async getTest(ctx: AuthedContext, id: string) {
    const test = await repo.findTestById(ctx.user.branchId, id);
    if (!test) throw notFound('Lab test');

    const services = await settingsService.pricedServices(ctx, [test.serviceId]);
    const svc = services.get(test.serviceId);

    return {
      id: test.id,
      serviceId: test.serviceId,
      code: svc?.code ?? 'UNKNOWN',
      name: svc?.name ?? 'Unknown test',
      category: svc?.category ?? 'LAB_TEST',
      basePrice: svc ? svc.priceMinor / 100 : 0,
      sampleType: test.sampleType,
      turnaroundHours: test.turnaroundHours,
      isActive: test.isActive,
      parameterCount: test.parameters.length,
      version: test.version,
      parameters: test.parameters.map((p) => ({
        id: p.id,
        name: p.name,
        unit: p.unit,
        decimalPlaces: p.decimalPlaces,
        defaultNormalLow: p.defaultNormalLow,
        defaultNormalHigh: p.defaultNormalHigh,
        defaultCriticalLow: p.defaultCriticalLow,
        defaultCriticalHigh: p.defaultCriticalHigh,
        position: p.position,
        ranges: p.ranges.map((r) => ({
          id: r.id,
          gender: r.gender,
          minAgeMonths: r.minAgeMonths,
          maxAgeMonths: r.maxAgeMonths,
          normalLow: r.normalLow,
          normalHigh: r.normalHigh,
          criticalLow: r.criticalLow,
          criticalHigh: r.criticalHigh,
        })),
      })),
    };
  },

  async createTest(ctx: AuthedContext, input: CreateLabTestInput) {
    const existing = await repo.findTestByServiceId(ctx.user.branchId, input.serviceId);
    if (existing) throw conflict('A lab test definition already exists for this service');
    if (await repo.findPackageByServiceId(ctx.user.branchId, input.serviceId)) {
      throw conflict('This service is already a lab package. Pick the service of a single test.');
    }

    return prisma.$transaction(async (tx) => {
      const test = await repo.createTest(
        {
          ...scope(ctx),
          ...stamp(ctx),
          serviceId: input.serviceId,
          sampleType: input.sampleType,
          turnaroundHours: input.turnaroundHours,
          isActive: input.isActive,
        },
        tx,
      );

      if (input.parameters && input.parameters.length > 0) {
        await repo.replaceParameters(
          test.id,
          ctx.user.hospitalId,
          ctx.user.branchId,
          ctx.user.id,
          input.parameters,
          tx,
        );
      }

      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'lab_test',
          entityId: test.id,
          summary: `Created lab test for service ${input.serviceId}`,
        },
        tx,
      );

      const created = await repo.findTestById(ctx.user.branchId, test.id, tx);
      const services = await settingsService.pricedServices(ctx, [test.serviceId], tx);
      const svc = services.get(test.serviceId);

      return {
        id: created!.id,
        serviceId: created!.serviceId,
        code: svc?.code ?? 'UNKNOWN',
        name: svc?.name ?? 'Unknown test',
        category: svc?.category ?? 'LAB_TEST',
        basePrice: svc ? svc.priceMinor / 100 : 0,
        sampleType: created!.sampleType,
        turnaroundHours: created!.turnaroundHours,
        isActive: created!.isActive,
        parameterCount: created!.parameters.length,
        version: created!.version,
        parameters: created!.parameters.map((p) => ({
          id: p.id,
          name: p.name,
          unit: p.unit,
          decimalPlaces: p.decimalPlaces,
          defaultNormalLow: p.defaultNormalLow,
          defaultNormalHigh: p.defaultNormalHigh,
          defaultCriticalLow: p.defaultCriticalLow,
          defaultCriticalHigh: p.defaultCriticalHigh,
          position: p.position,
          ranges: p.ranges.map((r) => ({
            id: r.id,
            gender: r.gender,
            minAgeMonths: r.minAgeMonths,
            maxAgeMonths: r.maxAgeMonths,
            normalLow: r.normalLow,
            normalHigh: r.normalHigh,
            criticalLow: r.criticalLow,
            criticalHigh: r.criticalHigh,
          })),
        })),
      };
    });
  },

  async updateTest(ctx: AuthedContext, id: string, input: UpdateLabTestInput) {
    return prisma.$transaction(async (tx) => {
      const existing = await repo.findTestById(ctx.user.branchId, id, tx);
      if (!existing) throw notFound('Lab test');
      assertVersion('lab test', existing, input.version);

      if (input.parameters) {
        // Results point at their parameter, so a parameter with results cannot be removed.
        const keep = new Set(input.parameters.map((p) => p.name.trim().toLowerCase()));
        const inUse = (await repo.parametersWithResults(id, ctx.user.branchId, tx)).filter((name) => !keep.has(name.trim().toLowerCase()));
        if (inUse.length > 0) {
          throw businessRule('PARAMETER_IN_USE', `${inUse.join(', ')} already has results and cannot be removed. Keep it in the list.`);
        }
      }

      const updated = await repo.updateTest(
        id,
        {
          sampleType: input.sampleType,
          turnaroundHours: input.turnaroundHours,
          isActive: input.isActive,
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );

      if (input.parameters) {
        await repo.replaceParameters(
          id,
          ctx.user.hospitalId,
          ctx.user.branchId,
          ctx.user.id,
          input.parameters,
          tx,
        );
      }

      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'lab_test',
          entityId: id,
          summary: `Updated lab test ${id}`,
        },
        tx,
      );

      const reloaded = await repo.findTestById(ctx.user.branchId, id, tx);
      const services = await settingsService.pricedServices(ctx, [updated.serviceId], tx);
      const svc = services.get(updated.serviceId);

      return {
        id: reloaded!.id,
        serviceId: reloaded!.serviceId,
        code: svc?.code ?? 'UNKNOWN',
        name: svc?.name ?? 'Unknown test',
        category: svc?.category ?? 'LAB_TEST',
        basePrice: svc ? svc.priceMinor / 100 : 0,
        sampleType: reloaded!.sampleType,
        turnaroundHours: reloaded!.turnaroundHours,
        isActive: reloaded!.isActive,
        parameterCount: reloaded!.parameters.length,
        version: reloaded!.version,
        parameters: reloaded!.parameters.map((p) => ({
          id: p.id,
          name: p.name,
          unit: p.unit,
          decimalPlaces: p.decimalPlaces,
          defaultNormalLow: p.defaultNormalLow,
          defaultNormalHigh: p.defaultNormalHigh,
          defaultCriticalLow: p.defaultCriticalLow,
          defaultCriticalHigh: p.defaultCriticalHigh,
          position: p.position,
          ranges: p.ranges.map((r) => ({
            id: r.id,
            gender: r.gender,
            minAgeMonths: r.minAgeMonths,
            maxAgeMonths: r.maxAgeMonths,
            normalLow: r.normalLow,
            normalHigh: r.normalHigh,
            criticalLow: r.criticalLow,
            criticalHigh: r.criticalHigh,
          })),
        })),
      };
    });
  },
};
