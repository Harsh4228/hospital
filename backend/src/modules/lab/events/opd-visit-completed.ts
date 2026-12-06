import { subscribe, type OpdVisitCompletedEvent } from '../../../common/events.ts';
import type { Db } from '../../../database/client.ts';
import type { AuthedContext } from '../../../common/request-context.ts';
import { settingsService } from '../../settings/index.ts';
import { labRepository as repo } from '../lab.repository.ts';
import { auditService } from '../../../audit/index.ts';

// A finished OPD visit becomes one lab order holding every ordered service that is a LAB_TEST
// with an active lab_test definition, and the tests of every active lab package among them. Imaging services are picked up by the radiology module's own handler. The visit's
// bill already charges the tests, so no bill is made here. Runs inside the visit's transaction.
export async function createOrderFromVisit(ctx: AuthedContext, event: OpdVisitCompletedEvent, tx: Db) {
  if (event.serviceIds.length === 0) return null;

  // Idempotent: one lab order per visit, even if the event is delivered twice.
  const existing = await repo.findOrderBySource(event.branchId, 'OPD', event.visitId, tx);
  if (existing) return existing.id;

  const services = await settingsService.pricedServices(ctx, event.serviceIds, tx);
  const labServiceIds = event.serviceIds.filter((id) => services.get(id)?.category === 'LAB_TEST');
  if (labServiceIds.length === 0) return null;

  // A package is one service on the bill; here it becomes its tests, each marked with the package.
  const packages = (await repo.findPackagesByServiceIds(event.branchId, labServiceIds, tx)).filter((p) => p.isActive);
  const fromPackage = new Map<string, (typeof packages)[number]>();
  for (const pkg of packages) for (const t of pkg.tests) if (!fromPackage.has(t.testId)) fromPackage.set(t.testId, pkg);
  const single = (await repo.findTestsByServiceIds(event.branchId, labServiceIds, tx)).filter((t) => t.isActive && !fromPackage.has(t.id));
  const packaged = fromPackage.size > 0 ? (await repo.findTestsByIds(event.branchId, [...fromPackage.keys()], tx)).filter((t) => t.isActive) : [];
  const tests = [...packaged, ...single];
  if (tests.length === 0) return null;
  const names = packages.length > 0 ? await settingsService.pricedServices(ctx, [...packaged.map((t) => t.serviceId), ...packages.map((p) => p.serviceId)], tx) : services;
  const nameOf = (serviceId: string) => services.get(serviceId)?.name ?? names.get(serviceId)?.name;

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
      testName: nameOf(t.serviceId) ?? 'Lab test',
      packageId: fromPackage.get(t.id)?.id ?? null,
      packageName: fromPackage.has(t.id) ? nameOf(fromPackage.get(t.id)!.serviceId) ?? 'Lab package' : null,
      status: 'ORDERED' as const,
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
