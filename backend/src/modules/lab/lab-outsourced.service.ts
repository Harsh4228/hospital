import { businessRule, conflict, notFound } from '../../common/errors.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { auditService, diffChanges } from '../../audit/index.ts';
import { labRepository as repo } from './lab.repository.ts';
import { labOrdersService } from './lab-orders.service.ts';
import { orderForUpdate, pickItems, CLOCK_SKEW_MS } from './lab-helpers.ts';
import type { OutsourceItemInput, ReceiveOutsourcedInput } from './lab.schemas.ts';

export const labOutsourcedService = {
  // Marks collected tests as sent to an outside lab. Results wait until the report is received.
  async outsourceItems(ctx: AuthedContext, id: string, input: OutsourceItemInput) {
    await prisma.$transaction(async (tx) => {
      const order = await orderForUpdate(ctx, id, input.version, tx);
      if (order.status !== 'COLLECTED' && order.status !== 'RESULT_ENTERED') {
        throw conflict('A test can be sent to an outside lab only after its sample is collected and before the order is verified.');
      }
      const sentAt = input.sentAt ? new Date(input.sentAt) : new Date();
      const expectedAt = input.expectedAt ? new Date(input.expectedAt) : null;
      if (sentAt.getTime() > Date.now() + CLOCK_SKEW_MS) throw businessRule('INVALID_DATE', 'The sent time cannot be in the future.');
      if (expectedAt && expectedAt < sentAt) throw businessRule('INVALID_DATE', 'The expected date must be after the sent time.');

      const items = pickItems(order.items, input.orderItemIds);
      for (const item of items) {
        if (item.status !== 'COLLECTED' || !item.sampleId) {
          throw businessRule('INVALID_OUTSOURCE', `${item.testName} is not waiting for a result, so it cannot be sent out.`);
        }
        if (item.outsourcedAt) {
          throw businessRule('ALREADY_OUTSOURCED', `${item.testName} was already sent to ${item.outsourceLabName ?? 'an outside lab'}.`);
        }
      }

      await repo.setOutsource(
        items.map((i) => i.id),
        { outsourceLabName: input.labName, outsourcedAt: sentAt, outsourcedBy: ctx.user.id, outsourceExpectedAt: expectedAt, outsourceReference: input.reference, updatedBy: ctx.user.id },
        tx,
      );
      await repo.updateOrder(id, { updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'lab_order',
          entityId: id,
          patientId: order.patientId,
          summary: `Sent ${items.map((i) => i.testName).join(', ')} on lab order ${order.orderNumber} to ${input.labName}`,
          changes: { outsourceLabName: { from: null, to: input.labName }, outsourceReference: { from: null, to: input.reference } },
        },
        tx,
      );
    });
    return labOrdersService.getOrder(ctx, id);
  },

  async receiveOutsourced(ctx: AuthedContext, id: string, input: ReceiveOutsourcedInput) {
    await prisma.$transaction(async (tx) => {
      const order = await orderForUpdate(ctx, id, input.version, tx);
      if (order.status === 'CANCELLED' || order.status === 'VERIFIED') {
        throw conflict('This order is closed.');
      }
      const receivedAt = input.receivedAt ? new Date(input.receivedAt) : new Date();
      if (receivedAt.getTime() > Date.now() + CLOCK_SKEW_MS) throw businessRule('INVALID_DATE', 'The received time cannot be in the future.');

      const items = pickItems(order.items, input.orderItemIds);
      for (const item of items) {
        if (!item.outsourcedAt || item.outsourceReceivedAt) {
          throw businessRule('NOT_OUTSOURCED', `${item.testName} is not waiting for an outside lab report.`);
        }
        if (receivedAt < item.outsourcedAt) {
          throw businessRule('INVALID_DATE', `The received time for ${item.testName} is before it was sent.`);
        }
      }

      await repo.setOutsource(items.map((i) => i.id), { outsourceReceivedAt: receivedAt, outsourceReceivedBy: ctx.user.id, updatedBy: ctx.user.id }, tx);
      await repo.updateOrder(id, { updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'lab_order', entityId: id, patientId: order.patientId, summary: `Received outside lab report for ${items.map((i) => i.testName).join(', ')} on lab order ${order.orderNumber}` },
        tx,
      );
    });
    return labOrdersService.getOrder(ctx, id);
  },
};
