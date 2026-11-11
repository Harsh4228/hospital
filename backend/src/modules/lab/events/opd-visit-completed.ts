import { subscribe, type OpdVisitCompletedEvent } from '../../../common/events.ts';
import type { Db } from '../../../database/client.ts';
import type { AuthedContext } from '../../../common/request-context.ts';
import { settingsService } from '../../settings/index.ts';
import { labRepository as repo } from '../lab.repository.ts';
import { auditService } from '../../../audit/index.ts';

// A finished OPD visit becomes one lab order holding every ordered service that is a LAB_TEST
// with an active lab_test definition. Imaging stays on the visit (radiology is Later). The visit's
// bill already charges the tests, so no bill is made here. Runs inside the visit's transaction.
export async function createOrderFromVisit(ctx: AuthedContext, event: OpdVisitCompletedEvent, tx: Db) {
  if (event.serviceIds.length === 0) return null;

  // Idempotent: one lab order per visit, even if the event is delivered twice.
  const existing = await repo.findOrderBySource(event.branchId, 'OPD', event.visitId, tx);
  if (existing) return existing.id;

  const services = await settingsService.pricedServices(ctx, event.serviceIds, tx);
  const labServiceIds = event.serviceIds.filter((id) => services.get(id)?.category === 'LAB_TEST');
  if (labServiceIds.length === 0) return null;

  const tests = (await repo.findTestsByServiceIds(event.branchId, labServiceIds, tx)).filter((t) => t.isActive);
  if (tests.length === 0) return null;

  const orderNumber = await settingsService.nextId(ctx, 'lab_order', tx);
  const stamp = { createdBy: ctx.user.id, updatedBy: ctx.user.id };
  const order = await repo.createOrder(
    {
      hospitalId: event.hospitalId,
      branchId: event.branchId,
      orderNumber,
      patientId: event.patientId,
      source: 'OPD',
      sourceId: event.visitId,
      orderingDoctorId: event.doctorId,
      status: 'ORDERED',
      ...stamp,
    },
    tests.map((t) => ({
      hospitalId: event.hospitalId,
      branchId: event.branchId,
      testId: t.id,
      serviceId: t.serviceId,
      testName: services.get(t.serviceId)?.name ?? 'Lab test',
      status: 'ORDERED',
      ...stamp,
    })),
    tx,
  );

  await auditService.record(
    ctx,
    { action: 'create', entity: 'lab_order', entityId: order.id, patientId: event.patientId, summary: `Placed lab order ${orderNumber} from OPD visit` },
    tx,
  );
  return order.id;
}

export function registerOpdVisitCompletedHandler() {
  subscribe('OpdVisitCompleted', async (ctx, event, tx) => {
    await createOrderFromVisit(ctx, event, tx);
  });
}
