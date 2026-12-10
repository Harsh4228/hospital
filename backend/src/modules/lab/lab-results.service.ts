import { publish } from '../../common/events.ts';
import { businessRule, conflict, notFound } from '../../common/errors.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { auditService, diffChanges } from '../../audit/index.ts';
import { patientsService } from '../patients/index.ts';
import { labRepository as repo } from './lab.repository.ts';
import { labOrdersService } from './lab-orders.service.ts';
import { stamp, scope, currentResults, orderForUpdate, patientForFlags, judge, isCritical } from './lab-helpers.ts';
import type { CorrectResultInput, EnterResultsInput } from './lab.schemas.ts';

export const labResultsService = {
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
        if (item.outsourcedAt && !item.outsourceReceivedAt) {
          throw businessRule('OUTSOURCE_PENDING', `${item.testName} is with ${item.outsourceLabName ?? 'an outside lab'}. Record that the report was received before entering results.`);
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
    return labOrdersService.getOrder(ctx, id);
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
    return labOrdersService.getOrder(ctx, id);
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
    return labOrdersService.getOrder(ctx, id);
  },
};
