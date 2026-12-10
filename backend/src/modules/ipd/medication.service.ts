import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { patientsService } from '../patients/index.ts';
import { ipdRepository as repo } from './ipd.repository.ts';
import type {
  CreateIpdMedicationOrderInput,
  CreateIpdNoteInput,
  MarkIpdDoseErrorInput,
  MarkIpdNoteErrorInput,
  RecordIpdMedicationDoseInput,
  StopIpdMedicationOrderInput,
} from './ipd.schemas.ts';
import { admissionOrThrow, assertOpen, readAudit, scope, stamp } from './ipd.shared.ts';

type Note = Awaited<ReturnType<typeof repo.createNote>>;
type Dose = Awaited<ReturnType<typeof repo.createMedicationDose>>;
type Order = Awaited<ReturnType<typeof repo.createMedicationOrder>>;

const toNote = (n: Note) => ({
  id: n.id,
  admissionId: n.admissionId,
  kind: n.kind,
  note: n.note,
  authorId: n.authorId,
  authorName: n.authorName,
  isEnteredInError: n.isEnteredInError,
  errorReason: n.errorReason,
  createdAt: n.createdAt.toISOString(),
});

const toDose = (d: Dose, names?: Map<string, string>) => ({
  id: d.id,
  orderId: d.orderId,
  dueTime: d.dueTime.toISOString(),
  status: d.status,
  givenAt: d.givenAt?.toISOString() ?? null,
  givenBy: d.givenBy,
  givenByName: d.givenByName ?? (d.givenBy ? (names?.get(d.givenBy) ?? null) : null),
  notes: d.notes,
  isEnteredInError: d.isEnteredInError,
  errorReason: d.errorReason,
});

const toOrder = (o: Order, orderedByName: string, doses: Dose[], names?: Map<string, string>) => ({
  id: o.id,
  admissionId: o.admissionId,
  medicineId: o.medicineId,
  medicine: o.medicine,
  dose: o.dose,
  route: o.route,
  frequency: o.frequency,
  instructions: o.instructions,
  startDate: o.startDate.toISOString().slice(0, 10),
  stopDate: o.stopDate ? o.stopDate.toISOString().slice(0, 10) : null,
  isStopped: o.isStopped,
  stoppedAt: o.stoppedAt?.toISOString() ?? null,
  stoppedBy: o.stoppedBy,
  stopReason: o.stopReason,
  orderedBy: o.orderedBy,
  orderedByName,
  createdAt: o.createdAt.toISOString(),
  doses: doses.map((d) => toDose(d, names)),
});
export const medicationService = {
  // ---- Clinical notes (never edited; a mistake is marked entered in error) --------------

  async listNotes(ctx: AuthedContext, admissionId: string) {
    const admission = await admissionOrThrow(ctx, admissionId);
    const notes = await repo.listNotes(admissionId);
    await readAudit(ctx, admission, 'the notes');
    return { data: notes.map(toNote) };
  },

  async addNote(ctx: AuthedContext, admissionId: string, input: CreateIpdNoteInput) {
    const admission = await admissionOrThrow(ctx, admissionId);

    return prisma.$transaction(async (tx) => {
      const note = await repo.createNote(
        { ...scope(ctx), ...stamp(ctx), admissionId, kind: input.kind, note: input.note, authorId: ctx.user.id, authorName: ctx.user.name },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'ipd_note', entityId: note.id, patientId: admission.patientId, summary: `Added a ${input.kind.toLowerCase()} note to admission ${admission.admissionNumber}` },
        tx,
      );
      return { data: toNote(note) };
    });
  },

  async markNoteError(ctx: AuthedContext, admissionId: string, noteId: string, input: MarkIpdNoteErrorInput) {
    const admission = await admissionOrThrow(ctx, admissionId);
    const note = await repo.findNoteById(noteId);
    if (!note || note.admissionId !== admission.id) throw notFound('Note');
    if (note.isEnteredInError) {
      throw businessRule('ALREADY_MARKED_ERROR', 'This note has already been marked entered in error.');
    }

    return prisma.$transaction(async (tx) => {
      if (!(await repo.markNoteInError(noteId, input.reason, ctx.user.id, tx))) {
        throw businessRule('ALREADY_MARKED_ERROR', 'This note has already been marked entered in error.');
      }
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'ipd_note',
          entityId: noteId,
          patientId: admission.patientId,
          summary: `Marked a note on admission ${admission.admissionNumber} entered in error: ${input.reason}`,
          changes: { isEnteredInError: { from: false, to: true } },
        },
        tx,
      );
      return { data: toNote({ ...note, isEnteredInError: true, errorReason: input.reason }) };
    });
  },

  // ---- Medication chart -------------------------------------------------------------------

  async listMedications(ctx: AuthedContext, admissionId: string) {
    const admission = await admissionOrThrow(ctx, admissionId);
    const orders = await repo.listMedicationOrders(admissionId);
    const names = await usersService.names(ctx, [
      ...orders.map((o) => o.orderedBy),
      ...orders.flatMap((o) => o.doses.flatMap((d) => (d.givenBy ? [d.givenBy] : []))),
    ]);
    await readAudit(ctx, admission, 'the medication chart');
    return { data: orders.map((o) => toOrder(o, names.get(o.orderedBy) ?? 'Doctor', o.doses, names)) };
  },

  async orderMedication(ctx: AuthedContext, admissionId: string, input: CreateIpdMedicationOrderInput) {
    const admission = await admissionOrThrow(ctx, admissionId);
    assertOpen(admission, 'Ordering a medicine');

    // The patient's allergies are checked when ordering, as well as shown on screen.
    const allergies = await patientsService.allergies(ctx, admission.patientId);
    const medicine = input.medicine.toLowerCase();
    for (const allergy of allergies) {
      const a = allergy.toLowerCase();
      if (a && (medicine.includes(a) || a.includes(medicine))) {
        throw businessRule('ALLERGY_ALERT', `This patient is allergic to ${allergy}. Choose another medicine.`);
      }
    }

    return prisma.$transaction(async (tx) => {
      const order = await repo.createMedicationOrder(
        {
          ...scope(ctx),
          ...stamp(ctx),
          admissionId,
          medicineId: input.medicineId ?? null,
          medicine: input.medicine,
          dose: input.dose,
          route: input.route ?? 'Oral',
          frequency: input.frequency,
          instructions: input.instructions ?? null,
          startDate: new Date(`${input.startDate}T00:00:00Z`),
          stopDate: input.stopDate ? new Date(`${input.stopDate}T00:00:00Z`) : null,
          orderedBy: ctx.user.id,
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'ipd_medication_order',
          entityId: order.id,
          patientId: admission.patientId,
          summary: `Ordered ${order.medicine} ${order.dose} (${order.frequency}) on admission ${admission.admissionNumber}`,
        },
        tx,
      );
      return { data: toOrder(order, ctx.user.name, []) };
    });
  },

  async stopMedicationOrder(ctx: AuthedContext, admissionId: string, orderId: string, input: StopIpdMedicationOrderInput) {
    const admission = await admissionOrThrow(ctx, admissionId);
    const order = await repo.findMedicationOrderById(orderId);
    if (!order || order.admissionId !== admission.id) throw notFound('Medication order');
    if (order.isStopped) throw businessRule('ORDER_ALREADY_STOPPED', 'This medicine has already been stopped.');

    return prisma.$transaction(async (tx) => {
      const stoppedAt = new Date();
      if (!(await repo.stopMedicationOrder(orderId, { stoppedBy: ctx.user.id, stopReason: input.reason, stoppedAt }, tx))) {
        throw businessRule('ORDER_ALREADY_STOPPED', 'This medicine has already been stopped.');
      }
      await auditService.record(
        ctx,
        { action: 'update', entity: 'ipd_medication_order', entityId: orderId, patientId: admission.patientId, summary: `Stopped ${order.medicine}: ${input.reason}` },
        tx,
      );
      const names = await usersService.names(ctx, [order.orderedBy]);
      return {
        data: toOrder({ ...order, isStopped: true, stoppedAt, stoppedBy: ctx.user.id, stopReason: input.reason }, names.get(order.orderedBy) ?? 'Doctor', order.doses, names),
      };
    });
  },

  // A dose record: given, held or missed (with a reason), by whom and when. One live record per
  // order and due time, so a double tap does not chart a dose twice.
  async recordMedicationDose(ctx: AuthedContext, admissionId: string, orderId: string, input: RecordIpdMedicationDoseInput) {
    const admission = await admissionOrThrow(ctx, admissionId);
    assertOpen(admission, 'Charting a dose');
    const order = await repo.findMedicationOrderById(orderId);
    if (!order || order.admissionId !== admission.id) throw notFound('Medication order');
    if (order.isStopped) throw businessRule('ORDER_STOPPED', `${order.medicine} has been stopped. Doses cannot be charted against it.`);
    if (input.status !== 'GIVEN' && !input.notes) {
      throw businessRule('DOSE_REASON_REQUIRED', 'Give the reason the dose was held or missed.', [{ path: 'notes', message: 'Give the reason' }]);
    }

    return prisma.$transaction(async (tx) => {
      await repo.lockOrder(orderId, tx);
      if (await repo.findLiveDose(orderId, input.dueTime, tx)) {
        throw businessRule('DOSE_ALREADY_RECORDED', 'This dose has already been charted. Mark the existing record entered in error to correct it.');
      }
      const given = input.status === 'GIVEN';
      const dose = await repo.createMedicationDose(
        {
          ...scope(ctx),
          ...stamp(ctx),
          admissionId,
          orderId,
          dueTime: input.dueTime,
          status: input.status,
          notes: input.notes ?? null,
          givenAt: given ? new Date() : null,
          givenBy: given ? ctx.user.id : null,
          givenByName: given ? ctx.user.name : null,
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'ipd_medication_dose', entityId: dose.id, patientId: admission.patientId, summary: `Charted ${order.medicine} as ${input.status.toLowerCase()}` },
        tx,
      );
      return { data: toDose(dose) };
    });
  },

  async markDoseError(ctx: AuthedContext, admissionId: string, orderId: string, doseId: string, input: MarkIpdDoseErrorInput) {
    const admission = await admissionOrThrow(ctx, admissionId);
    const dose = await repo.findMedicationDoseById(doseId);
    if (!dose || dose.orderId !== orderId || dose.admissionId !== admission.id) throw notFound('Dose record');
    if (dose.isEnteredInError) throw businessRule('ALREADY_MARKED_ERROR', 'This dose record has already been marked entered in error.');

    return prisma.$transaction(async (tx) => {
      if (!(await repo.markDoseInError(doseId, input.reason, ctx.user.id, tx))) {
        throw businessRule('ALREADY_MARKED_ERROR', 'This dose record has already been marked entered in error.');
      }
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'ipd_medication_dose',
          entityId: doseId,
          patientId: admission.patientId,
          summary: `Marked a dose record on admission ${admission.admissionNumber} entered in error: ${input.reason}`,
          changes: { isEnteredInError: { from: false, to: true } },
        },
        tx,
      );
      return { data: toDose({ ...dose, isEnteredInError: true, errorReason: input.reason }) };
    });
  },

};
