import { auditService } from '../../../audit/index.ts';
import { subscribe, type OpdVisitCompletedEvent } from '../../../common/events.ts';
import type { AuthedContext } from '../../../common/request-context.ts';
import type { Db } from '../../../database/client.ts';
import { settingsService } from '../../settings/index.ts';
import { radiologyRepository as repo } from '../radiology.repository.ts';
import { guessModality } from '../radiology.service.ts';

// A finished OPD visit becomes one imaging order per ordered IMAGING service (one accession
// number per study, as PACS expects). The visit's bill already charges them, so no bill is made
// here (billId stays null). Lab does the same for LAB_TEST services. Runs inside the visit's
// transaction, so the visit and its orders stand or fall together.
export async function createOrdersFromVisit(ctx: AuthedContext, event: OpdVisitCompletedEvent, tx: Db) {
  if (event.serviceIds.length === 0) return [];
  const services = await settingsService.pricedServices(ctx, event.serviceIds, tx);
  // Idempotent: a service already ordered from this visit is not ordered again.
  const done = await repo.serviceIdsForVisit(event.branchId, event.visitId, tx);
  const imaging = [...new Set(event.serviceIds)].filter((id) => services.get(id)?.category === 'IMAGING' && !done.has(id));

  const created: string[] = [];
  for (const serviceId of imaging) {
    const service = services.get(serviceId)!;
    const accessionNumber = await settingsService.nextId(ctx, 'radiology_accession', tx);
    const order = await repo.create(
      {
        hospitalId: event.hospitalId,
        branchId: event.branchId,
        createdBy: ctx.user.id,
        updatedBy: ctx.user.id,
        accessionNumber,
        patientId: event.patientId,
        source: 'OPD',
        opdVisitId: event.visitId,
        serviceId,
        studyName: service.name,
        modality: guessModality(service.code, service.name),
        orderingDoctorId: event.doctorId,
        status: 'ORDERED',
      },
      tx,
    );
    await auditService.record(
      ctx,
      { action: 'create', entity: 'radiology_order', entityId: order.id, patientId: event.patientId, summary: `Ordered ${service.name} (${accessionNumber}) from OPD visit` },
      tx,
    );
    created.push(order.id);
  }
  return created;
}

export function registerRadiologyOpdVisitCompleted() {
  subscribe('OpdVisitCompleted', async (ctx, event, tx) => {
    await createOrdersFromVisit(ctx, event, tx);
  });
}
