import type {
  CssdLoadRecalledEvent,
  InventoryStockLowEvent,
  IpdPatientAdmittedEvent,
  LabCriticalResultEvent,
  LabResultVerifiedEvent,
  PharmacyStockLowEvent,
} from '../../common/events.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { skipTake, toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import type { Db } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { staffService } from '../staff/index.ts';
import { notificationsRepository as repo, type NewNotification } from './notifications.repository.ts';
import type { ListNotificationsQuery } from './notifications.schemas.ts';

export const NOTIFICATION_KINDS = ['LAB_RESULT', 'LAB_CRITICAL', 'PHARMACY_STOCK_LOW', 'INVENTORY_STOCK_LOW', 'IPD_ADMISSION', 'CSSD_RECALL'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

interface Message {
  title: string;
  body: string | null;
  link: string | null;
}

interface Delivery {
  kind: NotificationKind;
  recipients: (string | null | undefined)[];
  entityId: string;
  patientId?: string | null;
  branchId: string;
  hospitalId: string;
  // The person who caused the event already knows; leave them out.
  skipActor?: boolean;
  // Do not repeat an alert the user has not read yet (low stock fires on every sale below the level).
  skipIfUnread?: boolean;
  // Text per recipient, so nobody reads more than their permissions allow.
  message: (userId: string) => Message;
}

async function deliver(ctx: AuthedContext, d: Delivery, tx: Db) {
  let recipients = [...new Set(d.recipients.filter((id): id is string => !!id))];
  if (d.skipActor) recipients = recipients.filter((id) => id !== ctx.user.id);
  if (d.skipIfUnread) {
    const already = await repo.usersWithUnread(recipients, d.kind, d.entityId, tx);
    recipients = recipients.filter((id) => !already.has(id));
  }
  const rows: NewNotification[] = recipients.map((userId) => ({
    hospitalId: d.hospitalId,
    branchId: d.branchId,
    userId,
    kind: d.kind,
    entityId: d.entityId,
    patientId: d.patientId ?? null,
    ...d.message(userId),
    createdBy: ctx.user.id,
    updatedBy: ctx.user.id,
  }));
  await repo.createMany(rows, tx);
}

const holders = async (ctx: AuthedContext, branchId: string, permission: string, tx: Db) =>
  new Set(await usersService.idsWithPermission(ctx, branchId, permission, tx));

async function ownOrThrow(ctx: AuthedContext, id: string) {
  // Someone else's notification is "not found", never "forbidden": its existence is not revealed.
  const row = await repo.findOwn(ctx.user.id, id);
  if (!row) throw notFound('Notification');
  return row;
}


export const notificationsService = {
  // ---- The current user's own notifications ------------------------------------------------

  async list(ctx: AuthedContext, query: ListNotificationsQuery) {
    const { rows, total } = await repo.list(ctx.user.id, { unread: query.unread, critical: query.critical, ...skipTake(query) });
    return toPage(rows, total, query);
  },

  async counts(ctx: AuthedContext) {
    const [unread, critical] = await Promise.all([repo.countUnread(ctx.user.id), repo.countUnacknowledgedCritical(ctx.user.id)]);
    return { unread, critical };
  },

  async markRead(ctx: AuthedContext, id: string) {
    await ownOrThrow(ctx, id);
    await repo.markRead(ctx.user.id, id);
    return (await repo.findOwn(ctx.user.id, id))!;
  },

  async markAllRead(ctx: AuthedContext) {
    return { updated: await repo.markAllRead(ctx.user.id) };
  },

  async acknowledge(ctx: AuthedContext, id: string) {
    const row = await ownOrThrow(ctx, id);
    if (row.kind !== 'LAB_CRITICAL') throw businessRule('NOT_CRITICAL', 'Only critical alerts need an acknowledgement.');
    await repo.acknowledge(ctx.user.id, id);
    return (await repo.findOwn(ctx.user.id, id))!;
  },

  // ---- Event handlers (run inside the publisher's transaction) -------------------------------

  // Lab orders name the doctor's staff record; notifications go to their login.
  async onLabResultVerified(ctx: AuthedContext, e: LabResultVerifiedEvent, tx: Db) {
    const doctorUserId = await staffService.userId(ctx, e.orderingDoctorId, tx);
    if (!doctorUserId) return;
    const labReaders = await holders(ctx, e.branchId, 'lab.read', tx);
    await deliver(
      ctx,
      {
        kind: 'LAB_RESULT',
        recipients: [doctorUserId],
        entityId: e.orderId,
        patientId: e.patientId,
        branchId: e.branchId,
        hospitalId: e.hospitalId,
        skipActor: true,
        message: (userId) =>
          labReaders.has(userId)
            ? { title: 'Lab result ready', body: 'Results for a test you ordered are verified.', link: `/lab/orders/${e.orderId}` }
            : { title: 'Lab result ready', body: 'Results for a test you ordered are verified. Ask the lab for the report.', link: null },
      },
      tx,
    );
  },

  // Sent to the ordering doctor and everyone who verifies lab results. Stays until acknowledged.
  async onLabCriticalResult(ctx: AuthedContext, e: LabCriticalResultEvent, tx: Db) {
    const [labReaders, verifiers, doctorUserId] = await Promise.all([
      holders(ctx, e.branchId, 'lab.read', tx),
      holders(ctx, e.branchId, 'lab.results.verify', tx),
      staffService.userId(ctx, e.orderingDoctorId, tx),
    ]);
    const level = e.flag === 'HH' ? 'critically high' : 'critically low';
    await deliver(
      ctx,
      {
        kind: 'LAB_CRITICAL',
        recipients: [doctorUserId, ...verifiers],
        entityId: e.orderId,
        patientId: e.patientId,
        branchId: e.branchId,
        hospitalId: e.hospitalId,
        skipActor: true,
        message: (userId) =>
          labReaders.has(userId)
            ? { title: `Critical value: ${e.parameterName}`, body: `${e.value} is ${level}. Review the patient now.`, link: `/lab/orders/${e.orderId}` }
            : { title: 'Critical lab value', body: 'A patient of yours has a critical lab result. Contact the lab now.', link: null },
      },
      tx,
    );
  },

  async onPharmacyStockLow(ctx: AuthedContext, e: PharmacyStockLowEvent, tx: Db) {
    const managers = await usersService.idsWithPermission(ctx, e.branchId, 'pharmacy.medicines.manage', tx);
    await deliver(
      ctx,
      {
        kind: 'PHARMACY_STOCK_LOW',
        recipients: managers,
        entityId: e.medicineId,
        branchId: e.branchId,
        hospitalId: e.hospitalId,
        skipIfUnread: true,
        message: () => ({
          title: `Low stock: ${e.medicineName}`,
          body: `${e.currentStock} left, reorder level ${e.reorderLevel}.`,
          link: '/pharmacy/medicines',
        }),
      },
      tx,
    );
  },

  async onInventoryStockLow(ctx: AuthedContext, e: InventoryStockLowEvent, tx: Db) {
    const managers = await usersService.idsWithPermission(ctx, e.branchId, 'inventory.items.manage', tx);
    await deliver(
      ctx,
      {
        kind: 'INVENTORY_STOCK_LOW',
        recipients: managers,
        entityId: e.itemId,
        branchId: e.branchId,
        hospitalId: e.hospitalId,
        skipIfUnread: true,
        message: () => ({
          title: `Low stock: ${e.itemName}`,
          body: `${e.currentStock} left, reorder level ${e.reorderLevel}.`,
          link: `/inventory/items/${e.itemId}`,
        }),
      },
      tx,
    );
  },

  // A failed sterilisation load: CSSD staff must fetch back every set still out at a department.
  async onCssdLoadRecalled(ctx: AuthedContext, e: CssdLoadRecalledEvent, tx: Db) {
    const cssdStaff = await usersService.idsWithPermission(ctx, e.branchId, 'cssd.manage', tx);
    const out = e.issuedSets.length;
    await deliver(
      ctx,
      {
        kind: 'CSSD_RECALL',
        recipients: cssdStaff,
        entityId: e.cycleId,
        branchId: e.branchId,
        hospitalId: e.hospitalId,
        message: () => ({
          title: `Load recalled: ${e.cycleNumber}`,
          body: out > 0 ? `${e.setIds.length} sets need reprocessing; ${out} still out at a department: ${e.issuedSets.map((s) => s.code).join(', ')}.` : `${e.setIds.length} sets need reprocessing.`,
          link: `/cssd/cycles/${e.cycleId}`,
        }),
      },
      tx,
    );
  },

  // To the admitting doctor; without one, to everyone who can see inpatients.
  async onIpdPatientAdmitted(ctx: AuthedContext, e: IpdPatientAdmittedEvent, tx: Db) {
    const ipdReaders = await holders(ctx, e.branchId, 'ipd.read', tx);
    await deliver(
      ctx,
      {
        kind: 'IPD_ADMISSION',
        recipients: e.admittingDoctorId ? [e.admittingDoctorId] : [...ipdReaders],
        entityId: e.admissionId,
        patientId: e.patientId,
        branchId: e.branchId,
        hospitalId: e.hospitalId,
        skipActor: true,
        message: (userId) =>
          ipdReaders.has(userId)
            ? { title: 'New admission', body: 'A patient has been admitted to a ward bed.', link: `/ipd/${e.admissionId}` }
            : { title: 'New admission', body: 'A patient has been admitted under your care.', link: null },
      },
      tx,
    );
  },
};
