import { publish } from '../../common/events.ts';
import { businessRule, conflict, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { auditService } from '../../audit/index.ts';
import { billingService } from '../billing/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { usersService } from '../auth/index.ts';
import { staffService } from '../staff/index.ts';
import { ageInMonths, findActiveRange, formatReferenceRange, judgeLabValue, type RangeDef } from './lab-flags.ts';
import { labRepository as repo } from './lab.repository.ts';
import type {
  CancelLabOrderInput,
  CollectSampleInput,
  CorrectResultInput,
  CreateLabOrderInput,
  CreateLabTestInput,
  EnterResultsInput,
  ListLabOrdersQuery,
  ListLabTestsQuery,
  UpdateLabTestInput,
} from './lab.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

export const labService = {
  // ---- Test Master ---------------------------------------------------------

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

  // ---- Orders --------------------------------------------------------------

  async listOrders(ctx: AuthedContext, query: ListLabOrdersQuery) {
    if (query.patientId) {
      await auditService.record(ctx, {
        action: 'read',
        entity: 'lab_order',
        entityId: query.patientId,
        patientId: query.patientId,
        summary: 'Viewed patient lab orders list',
      });
    }

    const { rows, total } = await repo.listOrders(ctx.user.branchId, query);
    const patientIds = rows.map((r) => r.patientId);
    const doctorIds = rows.map((r) => r.orderingDoctorId).filter((id): id is string => Boolean(id));

    const [patients, doctorNames] = await Promise.all([
      patientsService.briefs(ctx, patientIds),
      staffService.names(ctx, doctorIds),
    ]);

    const data = rows.map((row) => {
      const p = patients.get(row.patientId);
      const doctorName = row.orderingDoctorId ? doctorNames.get(row.orderingDoctorId) ?? null : null;
      // Flags say something about the result, so they stay hidden outside the lab until verified.
      const visible = canSeeUnverified(ctx) || row.status === 'VERIFIED';
      const results = visible ? currentResults(row.results) : [];

      return {
        id: row.id,
        orderNumber: row.orderNumber,
        patientId: row.patientId,
        patientName: p?.fullName ?? 'Unknown patient',
        uhid: p?.mrn ?? '',
        orderingDoctorId: row.orderingDoctorId,
        orderingDoctorName: doctorName,
        source: row.source,
        sourceId: row.sourceId,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        verifiedAt: row.verifiedAt?.toISOString() ?? null,
        billId: row.billId,
        itemCount: row.items.length,
        hasAbnormal: results.some((r) => r.flag && r.flag !== 'NORMAL'),
        hasCritical: results.some((r) => isCritical(r.flag)),
      };
    });

    return toPage(data, total, query);
  },

  async getOrder(ctx: AuthedContext, id: string) {
    const order = await repo.findOrderById(ctx.user.branchId, id);
    if (!order) throw notFound('Lab order');

    await auditService.record(ctx, {
      action: 'read',
      entity: 'lab_order',
      entityId: order.id,
      patientId: order.patientId,
      summary: `Viewed lab order ${order.orderNumber}`,
    });

    // Results are not visible outside the lab until verified.
    const allowUnverified = canSeeUnverified(ctx) || order.status === 'VERIFIED';

    const [patient, doctorNames, userNames] = await Promise.all([
      patientsService.brief(ctx, order.patientId),
      order.orderingDoctorId ? staffService.names(ctx, [order.orderingDoctorId]) : new Map<string, string>(),
      usersService.names(ctx, [
        ...order.items.flatMap((i) => i.results.map((r) => r.enteredBy)),
        ...order.items.map((i) => i.sample?.collectedBy).filter((id): id is string => Boolean(id)),
      ]),
    ]);

    const sampleMap = new Map<string, { id: string; sampleNumber: string; sampleType: string; collectedAt: string; collectedBy?: { id: string; name: string } | null }>();
    for (const item of order.items) {
      if (item.sample && !sampleMap.has(item.sample.id)) {
        sampleMap.set(item.sample.id, {
          id: item.sample.id,
          sampleNumber: item.sample.sampleNumber,
          sampleType: item.sample.sampleType,
          collectedAt: item.sample.collectedAt.toISOString(),
          collectedBy: item.sample.collectedBy
            ? { id: item.sample.collectedBy, name: userNames.get(item.sample.collectedBy) ?? 'Staff' }
            : null,
        });
      }
    }

    const visibleOrderResults = allowUnverified ? currentResults(order.results) : [];
    const valueById = new Map(order.results.map((r) => [r.id, r.value]));

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      patientId: order.patientId,
      patientName: patient?.fullName ?? 'Unknown patient',
      uhid: patient?.mrn ?? '',
      orderingDoctorId: order.orderingDoctorId,
      orderingDoctorName: order.orderingDoctorId ? doctorNames.get(order.orderingDoctorId) ?? null : null,
      source: order.source,
      sourceId: order.sourceId,
      status: order.status,
      createdAt: order.createdAt.toISOString(),
      verifiedAt: order.verifiedAt?.toISOString() ?? null,
      billId: order.billId,
      itemCount: order.items.length,
      hasAbnormal: visibleOrderResults.some((r) => r.flag && r.flag !== 'NORMAL'),
      hasCritical: visibleOrderResults.some((r) => isCritical(r.flag)),
      version: order.version,
      patient: {
        gender: patient.gender,
        dateOfBirth: patient.dateOfBirth,
        phone: patient.phone,
      },
      cancelReason: order.cancelReason,
      cancelledAt: order.cancelledAt?.toISOString() ?? null,
      samples: Array.from(sampleMap.values()),
      items: order.items.map((item) => {
        // Only the results in force; replaced ones stay in the table as history.
        const visibleResults = allowUnverified ? currentResults(item.results) : [];

        return {
          id: item.id,
          testId: item.testId,
          serviceId: item.serviceId,
          testName: item.testName,
          sampleId: item.sampleId,
          sampleNumber: item.sample?.sampleNumber ?? null,
          status: item.status,
          results: visibleResults.map((r) => ({
            id: r.id,
            orderItemId: r.orderItemId,
            parameterId: r.parameterId,
            parameterName: r.parameterName,
            value: r.value,
            numericValue: r.numericValue,
            unit: r.unit,
            referenceRange: r.referenceRange,
            flag: r.flag,
            notes: r.notes,
            isCorrected: r.isCorrected,
            correctionReason: r.correctionReason,
            previousValue: r.isCorrected && r.previousResultId ? valueById.get(r.previousResultId) ?? null : null,
            enteredAt: r.enteredAt.toISOString(),
            enteredBy: r.enteredBy ? { id: r.enteredBy, name: userNames.get(r.enteredBy) ?? 'Staff' } : null,
          })),
        };
      }),
    };
  },

  async createOrder(ctx: AuthedContext, input: CreateLabOrderInput) {
    const testIds = [...new Set(input.testIds)];
    const tests = await repo.findTestsByIds(ctx.user.branchId, testIds);
    if (tests.length !== testIds.length) {
      throw notFound('One or more selected lab tests');
    }
    if (tests.some((t) => !t.isActive)) {
      throw businessRule('TEST_INACTIVE', 'One of the selected lab tests is no longer offered.');
    }

    const services = await settingsService.pricedServices(
      ctx,
      tests.map((t) => t.serviceId),
    );

    const orderId = await prisma.$transaction(async (tx) => {
      const orderNumber = await settingsService.nextId(ctx, 'lab_order', tx);

      let billId: string | null = null;
      if (input.source === 'WALK_IN') {
        billId = await billingService.createVisitBill(
          ctx,
          {
            patientId: input.patientId,
            note: `Lab order ${orderNumber}`,
            fee: null,
            serviceIds: tests.map((t) => t.serviceId),
          },
          tx,
        );
      }

      const order = await repo.createOrder(
        {
          ...scope(ctx),
          ...stamp(ctx),
          orderNumber,
          patientId: input.patientId,
          source: input.source,
          sourceId: input.sourceId,
          orderingDoctorId: input.orderingDoctorId,
          status: 'ORDERED',
          billId,
        },
        tests.map((t) => ({
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          testId: t.id,
          serviceId: t.serviceId,
          testName: services.get(t.serviceId)?.name ?? 'Lab test',
          status: 'ORDERED',
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
        })),
        tx,
      );

      await auditService.record(
        ctx,
        { action: 'create', entity: 'lab_order', entityId: order.id, patientId: input.patientId, summary: `Placed lab order ${orderNumber}` },
        tx,
      );
      return order.id;
    });

    // Read after commit, so the response shows what was saved.
    return labService.getOrder(ctx, orderId);
  },

  async cancelOrder(ctx: AuthedContext, id: string, input: CancelLabOrderInput) {
    await prisma.$transaction(async (tx) => {
      const order = await orderForUpdate(ctx, id, input.version, tx);
      if (order.status !== 'ORDERED') {
        throw conflict('An order cannot be cancelled once its sample has been collected.');
      }

      await repo.updateOrder(
        id,
        { status: 'CANCELLED', cancelReason: input.reason, cancelledAt: new Date(), cancelledBy: ctx.user.id, updatedBy: ctx.user.id },
        input.version,
        tx,
      );
      await repo.updateOrderItemsStatus(id, 'CANCELLED', tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'lab_order', entityId: id, patientId: order.patientId, summary: `Cancelled lab order ${order.orderNumber}: ${input.reason}` },
        tx,
      );
    });
    return labService.getOrder(ctx, id);
  },

  async collectSample(ctx: AuthedContext, id: string, input: CollectSampleInput) {
    await prisma.$transaction(async (tx) => {
      const order = await orderForUpdate(ctx, id, input.version, tx);
      if (order.status !== 'ORDERED') {
        throw conflict('The sample for this order has already been collected, or the order was cancelled.');
      }

      const sampleNumber = await settingsService.nextId(ctx, 'lab_sample', tx);
      await repo.createSample(
        { ...scope(ctx), ...stamp(ctx), sampleNumber, sampleType: input.sampleType, collectedBy: ctx.user.id, collectedAt: new Date() },
        order.items.filter((i) => i.status !== 'CANCELLED').map((i) => i.id),
        tx,
      );
      await repo.updateOrder(id, { status: 'COLLECTED', updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'lab_order', entityId: id, patientId: order.patientId, summary: `Collected ${input.sampleType} sample (${sampleNumber}) for lab order ${order.orderNumber}` },
        tx,
      );
    });
    return labService.getOrder(ctx, id);
  },

  // Entering a value again before verification adds a new row that replaces the old one
  // (previousResultId); nothing is overwritten.
  async enterResults(ctx: AuthedContext, id: string, input: EnterResultsInput) {
    await prisma.$transaction(async (tx) => {
      const order = await orderForUpdate(ctx, id, input.version, tx);
      if (order.status !== 'COLLECTED' && order.status !== 'RESULT_ENTERED') {
        throw conflict('Results can be entered only after the sample is collected and before the order is verified.');
      }

      const items = new Map(order.items.map((i) => [i.id, i]));
      const params = new Map(
        (await repo.findParameters(ctx.user.branchId, [...new Set(input.results.map((r) => r.parameterId))], tx)).map((p) => [p.id, p]),
      );
      const seen = new Set<string>();
      for (const r of input.results) {
        const item = items.get(r.orderItemId);
        if (!item || !item.sampleId || (item.status !== 'COLLECTED' && item.status !== 'RESULT_ENTERED')) {
          throw businessRule('INVALID_RESULT', 'A result is for a test that is not waiting for results on this order.');
        }
        const param = params.get(r.parameterId);
        if (!param || param.testId !== item.testId) {
          throw businessRule('INVALID_RESULT', 'A result is for a parameter that is not part of its test.');
        }
        const key = `${r.orderItemId}:${r.parameterId}`;
        if (seen.has(key)) throw businessRule('INVALID_RESULT', 'Each parameter can have only one value.');
        seen.add(key);
      }

      const patient = patientForFlags(await patientsService.brief(ctx, order.patientId, tx));
      const inForce = new Map(currentResults(order.results).map((r) => [`${r.orderItemId}:${r.parameterId}`, r.id]));
      const now = new Date();

      const rows = input.results.map((r) => {
        const item = items.get(r.orderItemId)!;
        const param = params.get(r.parameterId)!;
        const judged = judge(param, r.value, patient, item.sample?.collectedAt ?? now);
        return {
          ...scope(ctx),
          ...stamp(ctx),
          orderId: order.id,
          orderItemId: r.orderItemId,
          parameterId: r.parameterId,
          parameterName: param.name,
          value: r.value,
          ...judged,
          notes: r.notes ?? null,
          previousResultId: inForce.get(`${r.orderItemId}:${r.parameterId}`) ?? null,
          enteredBy: ctx.user.id,
          enteredAt: now,
        };
      });

      await repo.createResults(rows, tx);
      await repo.setItemsStatus([...new Set(input.results.map((r) => r.orderItemId))], 'RESULT_ENTERED', tx);
      await repo.updateOrder(id, { status: 'RESULT_ENTERED', updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'lab_order', entityId: id, patientId: order.patientId, summary: `Entered test results for lab order ${order.orderNumber}` },
        tx,
      );
    });
    return labService.getOrder(ctx, id);
  },

  async verifyOrder(ctx: AuthedContext, id: string, expectedVersion: number) {
    await prisma.$transaction(async (tx) => {
      const order = await orderForUpdate(ctx, id, expectedVersion, tx);
      if (order.status !== 'RESULT_ENTERED') {
        throw conflict('Only an order with results entered can be verified.');
      }
      // A second person checks the results (owner's decision).
      if (order.results.some((r) => r.enteredBy === ctx.user.id)) {
        throw businessRule('SAME_PERSON_VERIFY', 'You entered results on this order, so someone else in the lab must verify it.');
      }
      const results = currentResults(order.results);
      const waiting = order.items.filter((i) => i.status !== 'CANCELLED' && !results.some((r) => r.orderItemId === i.id));
      if (waiting.length > 0) {
        throw businessRule('RESULTS_INCOMPLETE', `Enter results for ${waiting.map((i) => i.testName).join(', ')} before verifying.`);
      }

      await repo.updateOrder(
        id,
        { status: 'VERIFIED', verifiedAt: new Date(), verifiedBy: ctx.user.id, updatedBy: ctx.user.id },
        expectedVersion,
        tx,
      );
      await repo.updateOrderItemsStatus(id, 'VERIFIED', tx);

      await publish(
        ctx,
        { name: 'LabResultVerified', orderId: order.id, patientId: order.patientId, orderingDoctorId: order.orderingDoctorId, branchId: ctx.user.branchId, hospitalId: ctx.user.hospitalId },
        tx,
      );
      for (const res of results) {
        if (isCritical(res.flag)) {
          await publish(
            ctx,
            {
              name: 'LabCriticalResult',
              orderId: order.id,
              patientId: order.patientId,
              orderingDoctorId: order.orderingDoctorId,
              parameterName: res.parameterName,
              value: res.value,
              flag: res.flag,
              branchId: ctx.user.branchId,
              hospitalId: ctx.user.hospitalId,
            },
            tx,
          );
        }
      }

      await auditService.record(
        ctx,
        { action: 'update', entity: 'lab_order', entityId: id, patientId: order.patientId, summary: `Verified and released lab results for order ${order.orderNumber}` },
        tx,
      );
    });
    return labService.getOrder(ctx, id);
  },

  // A verified result is never overwritten: the correction is a new row pointing at the old one.
  async correctResult(ctx: AuthedContext, id: string, input: CorrectResultInput) {
    await prisma.$transaction(async (tx) => {
      const order = await orderForUpdate(ctx, id, input.version, tx);
      if (order.status !== 'VERIFIED') {
        throw conflict('Only results on a verified order are corrected; before that, enter the value again.');
      }

      const previous = order.results.find((r) => r.id === input.resultId);
      if (!previous) throw notFound('Lab result');
      if (!currentResults(order.results).some((r) => r.id === previous.id)) {
        throw businessRule('RESULT_SUPERSEDED', 'This value has already been corrected. Correct the latest value instead.');
      }

      const [param] = await repo.findParameters(ctx.user.branchId, [previous.parameterId], tx);
      const item = order.items.find((i) => i.id === previous.orderItemId);
      const patient = patientForFlags(await patientsService.brief(ctx, order.patientId, tx));
      const judged = judge(param, input.value, patient, item?.sample?.collectedAt ?? new Date());

      const corrected = await repo.createCorrectedResult(
        {
          ...scope(ctx),
          ...stamp(ctx),
          orderId: order.id,
          orderItemId: previous.orderItemId,
          parameterId: previous.parameterId,
          parameterName: previous.parameterName,
          value: input.value,
          ...judged,
          notes: previous.notes,
          isCorrected: true,
          correctionReason: input.reason,
          previousResultId: previous.id,
          enteredBy: ctx.user.id,
          enteredAt: new Date(),
          version: previous.version + 1,
        },
        tx,
      );

      await repo.updateOrder(id, { updatedBy: ctx.user.id }, input.version, tx);

      if (isCritical(judged.flag)) {
        await publish(
          ctx,
          {
            name: 'LabCriticalResult',
            orderId: order.id,
            patientId: order.patientId,
            orderingDoctorId: order.orderingDoctorId,
            parameterName: previous.parameterName,
            value: input.value,
            flag: judged.flag,
            branchId: ctx.user.branchId,
            hospitalId: ctx.user.hospitalId,
          },
          tx,
        );
      }

      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'lab_result',
          entityId: corrected.id,
          patientId: order.patientId,
          summary: `Corrected result for ${previous.parameterName} on order ${order.orderNumber}: ${input.reason}`,
          changes: { value: { from: previous.value, to: input.value }, flag: { from: previous.flag, to: judged.flag } },
        },
        tx,
      );
    });
    return labService.getOrder(ctx, id);
  },
};

// ---- Helpers ----------------------------------------------------------------

type ParameterRow = Awaited<ReturnType<typeof repo.findParameters>>[number];
type FlagPatient = { gender: string; dateOfBirth: Date };

const isCritical = (flag: string | null | undefined): flag is 'LL' | 'HH' => flag === 'LL' || flag === 'HH';

// Lab staff see results before verification; everyone else only after.
const canSeeUnverified = (ctx: AuthedContext) =>
  ctx.user.permissions.has('lab.results.enter') || ctx.user.permissions.has('lab.results.verify');

// The results in force: a re-entered or corrected result replaces the one it points at.
export function currentResults<R extends { id: string; previousResultId: string | null }>(results: R[]): R[] {
  const replaced = new Set(results.map((r) => r.previousResultId).filter((v): v is string => Boolean(v)));
  return results.filter((r) => !replaced.has(r.id));
}

// Read the order inside the saving transaction and check the version the client loaded.
async function orderForUpdate(ctx: AuthedContext, id: string, expectedVersion: number, tx: Db) {
  const order = await repo.findOrderById(ctx.user.branchId, id, tx);
  if (!order) throw notFound('Lab order');
  assertVersion('lab order', order, expectedVersion);
  return order;
}

function patientForFlags(patient: { gender: string | null; dateOfBirth: string | Date | null }): FlagPatient {
  return { gender: patient.gender ?? 'ANY', dateOfBirth: new Date(patient.dateOfBirth ?? Date.now()) };
}

// Flag, unit and reference range for one value, judged on the patient's sex and age when the
// sample was taken. All three are copied onto the result row, so later edits to the test master
// never change a result already entered.
export function judge(param: ParameterRow | undefined, value: string, patient: FlagPatient, at: Date) {
  const n = Number(value.trim());
  const isNum = value.trim() !== '' && Number.isFinite(n);
  if (!param) return { numericValue: isNum ? n : null, unit: null, referenceRange: null, flag: null };

  const config = {
    defaultNormalLow: param.defaultNormalLow,
    defaultNormalHigh: param.defaultNormalHigh,
    defaultCriticalLow: param.defaultCriticalLow,
    defaultCriticalHigh: param.defaultCriticalHigh,
    ranges: param.ranges.map(
      (rng): RangeDef => ({
        gender: rng.gender,
        minAgeMonths: rng.minAgeMonths,
        maxAgeMonths: rng.maxAgeMonths,
        normalLow: rng.normalLow,
        normalHigh: rng.normalHigh,
        criticalLow: rng.criticalLow,
        criticalHigh: rng.criticalHigh,
      }),
    ),
  };
  const range = findActiveRange(config, patient.gender, ageInMonths(patient.dateOfBirth, at));
  const text = formatReferenceRange(range, param.unit);
  return {
    numericValue: isNum ? n : null,
    unit: param.unit,
    referenceRange: text === '—' ? null : text,
    flag: isNum ? judgeLabValue(n, config, patient, at) : null,
  };
}
