import { auditService } from '../../audit/index.ts';
import { AppError, businessRule, conflict, notFound } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import { staleRecord } from '../../common/optimistic-lock.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { bedsService } from '../beds/index.ts';
import { billingService } from '../billing/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { ipdRepository as repo } from './ipd.repository.ts';
import type {
  CreateIpdAdmissionInput,
  CreateIpdDischargeSummaryInput,
  CreateIpdMedicationOrderInput,
  CreateIpdNoteInput,
  DischargeIpdAdmissionInput,
  FinaliseIpdBillInput,
  ListAdmissionsQuery,
  MarkIpdDoseErrorInput,
  MarkIpdNoteErrorInput,
  RecordIpdMedicationDoseInput,
  StopIpdMedicationOrderInput,
  TransferIpdBedInput,
} from './ipd.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

const rupees = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type Admission = NonNullable<Awaited<ReturnType<typeof repo.findAdmissionById>>>;
type Note = Awaited<ReturnType<typeof repo.createNote>>;
type Dose = Awaited<ReturnType<typeof repo.createMedicationDose>>;
type Order = Awaited<ReturnType<typeof repo.createMedicationOrder>>;

async function admissionOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const admission = await repo.findAdmissionById(ctx.user.branchId, id, db);
  if (!admission) throw notFound('Admission');
  return admission;
}

function assertOpen(admission: Admission, what: string) {
  if (admission.status !== 'ADMITTED') {
    throw businessRule('ADMISSION_NOT_ACTIVE', `This patient has been discharged. ${what} is only possible during the stay.`);
  }
}

// When a claim on the admission row fails: say why in words.
async function claimFailed(ctx: AuthedContext, id: string, db: Db): Promise<never> {
  const now = await repo.findAdmissionById(ctx.user.branchId, id, db);
  if (!now) throw notFound('Admission');
  if (now.status === 'DISCHARGED') throw businessRule('ALREADY_DISCHARGED', 'This patient has already been discharged.');
  throw staleRecord('admission', now.version);
}

async function readAudit(ctx: AuthedContext, admission: Pick<Admission, 'id' | 'patientId' | 'admissionNumber'>, what: string, db: Db = prisma) {
  await auditService.record(
    ctx,
    { action: 'read', entity: 'ipd_admission', entityId: admission.id, patientId: admission.patientId, summary: `Viewed ${what} of admission ${admission.admissionNumber}` },
    db,
  );
}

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

// Room charge lines as the running bill will carry them.
function roomBillLines(lines: Awaited<ReturnType<typeof bedsService.chargeableDays>>['lines']) {
  return lines.map((l) => ({
    code: `ROOM-${l.bedType}`,
    name: `Room charge, ${l.wardName} bed ${l.bedCode} (${l.from === l.to ? l.from : `${l.from} to ${l.to}`})`,
    quantity: l.days,
    unitPriceMinor: l.dailyRateMinor,
    tax: l.taxPercent > 0 ? { name: `GST ${l.taxPercent}%`, rateBasisPoints: l.taxPercent * 100 } : null,
  }));
}

export const ipdService = {
  // ---- Admissions -----------------------------------------------------------

  // Admission, running bill, bed and advance deposit are saved in one transaction: if the bed was
  // just taken or the deposit fails, nothing is kept. One open admission per patient, checked
  // under a per-patient lock so two desks cannot both admit.
  async admit(ctx: AuthedContext, input: CreateIpdAdmissionInput) {
    return prisma.$transaction(async (tx) => {
      await repo.lockPatient(input.patientId, tx);
      const existing = await repo.findOpenAdmissionForPatient(ctx.user.branchId, input.patientId, tx);
      if (existing) {
        throw businessRule(
          'PATIENT_ALREADY_ADMITTED',
          `This patient is already admitted (${existing.admissionNumber}). Discharge them before admitting again.`,
        );
      }
      const patient = await patientsService.brief(ctx, input.patientId, tx);
      const admissionNumber = await settingsService.nextId(ctx, 'ipd_admission', tx);

      // The running bill: one open draft per admission. Room charges are added when it is finalised.
      const billId = await billingService.createRunningBill(ctx, { patientId: patient.id, note: `Inpatient stay ${admissionNumber}` }, tx);

      const admission = await repo.createAdmission(
        {
          ...scope(ctx),
          ...stamp(ctx),
          admissionNumber,
          patientId: patient.id,
          admittingDoctorId: input.admittingDoctorId,
          departmentId: input.departmentId ?? null,
          source: input.source ?? 'DIRECT',
          sourceVisitId: input.sourceVisitId ?? null,
          reason: input.reason,
          bedId: input.bedId,
          billId,
          status: 'ADMITTED',
        },
        tx,
      );

      await bedsService.assign(ctx, { bedId: input.bedId, admissionId: admission.id, patientId: patient.id }, tx);
      const bed = (await bedsService.bedsBriefs(ctx.user.branchId, [input.bedId])).get(input.bedId);

      if (input.depositMinor && input.depositMinor > 0) {
        await billingService.takeDeposit(
          ctx,
          { patientId: patient.id, amountMinor: input.depositMinor, mode: input.depositMode ?? 'CASH', note: `Advance deposit for inpatient stay ${admissionNumber}` },
          tx,
        );
      }

      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'ipd_admission',
          entityId: admission.id,
          patientId: patient.id,
          summary: `Admitted ${patient.fullName} (${patient.mrn}) as ${admissionNumber}${input.depositMinor ? ` with a deposit of ${rupees(input.depositMinor)}` : ''}`,
        },
        tx,
      );

      // Inside the transaction: if a subscriber fails, the admission is not kept either.
      await publish(
        ctx,
        {
          name: 'IpdPatientAdmitted',
          admissionId: admission.id,
          patientId: patient.id,
          wardId: bed?.wardId ?? '',
          bedId: input.bedId,
          admittingDoctorId: input.admittingDoctorId,
          branchId: ctx.user.branchId,
          hospitalId: ctx.user.hospitalId,
        },
        tx,
      );

      return { data: await this.detail(ctx, await admissionOrThrow(ctx, admission.id, tx)) };
    });
  },

  async getAdmission(ctx: AuthedContext, id: string) {
    const admission = await admissionOrThrow(ctx, id);
    const data = await this.detail(ctx, admission);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'ipd_admission',
      entityId: id,
      patientId: admission.patientId,
      summary: `Viewed admission ${admission.admissionNumber} of ${data.patientName} (${data.uhid})`,
    });
    return { data };
  },

  // For Pharmacy ward indents: the admission's patient, running bill and where the patient lies
  // now. The caller audits the read.
  async admissionBrief(ctx: AuthedContext, id: string, db: Db = prisma) {
    const admission = await admissionOrThrow(ctx, id, db);
    const bed = (await bedsService.bedsBriefs(ctx.user.branchId, [admission.bedId])).get(admission.bedId);
    return {
      id: admission.id,
      admissionNumber: admission.admissionNumber,
      patientId: admission.patientId,
      billId: admission.billId,
      status: admission.status,
      wardName: bed?.wardName ?? 'Ward',
      bedCode: bed?.code ?? 'Bed',
    };
  },

  // For the front desk enquiry: where an admitted patient lies now (no clinical detail). The
  // caller audits the read. Null when the patient is not admitted.
  async currentLocation(ctx: AuthedContext, patientId: string) {
    const admission = await repo.findOpenAdmissionForPatient(ctx.user.branchId, patientId);
    if (!admission) return null;
    const [bed, doctors] = await Promise.all([
      bedsService.bedsBriefs(ctx.user.branchId, [admission.bedId]).then((m) => m.get(admission.bedId)),
      usersService.names(ctx, [admission.admittingDoctorId]),
    ]);
    return {
      admissionId: admission.id,
      admissionNumber: admission.admissionNumber,
      wardName: bed?.wardName ?? 'Ward',
      roomName: bed?.roomName ?? null,
      bedCode: bed?.code ?? 'Bed',
      doctorName: doctors.get(admission.admittingDoctorId) ?? null,
      admittedAt: admission.admittedAt.toISOString(),
    };
  },

  // For visitor passes: is this patient admitted right now?
  async openAdmissionId(ctx: AuthedContext, patientId: string, db: Db = prisma) {
    return (await repo.findOpenAdmissionForPatient(ctx.user.branchId, patientId, db))?.id ?? null;
  },

  async detail(ctx: AuthedContext, admission: Admission) {
    const [patientMap, doctorNames, bedMap, departmentNames] = await Promise.all([
      patientsService.briefs(ctx, [admission.patientId]),
      usersService.names(ctx, [admission.admittingDoctorId]),
      bedsService.bedsBriefs(ctx.user.branchId, [admission.bedId]),
      admission.departmentId ? settingsService.departmentNames(ctx, [admission.departmentId]) : new Map<string, string>(),
    ]);
    const patient = patientMap.get(admission.patientId);
    const bed = bedMap.get(admission.bedId);
    const summary = admission.dischargeSummary;

    return {
      id: admission.id,
      admissionNumber: admission.admissionNumber,
      patientId: admission.patientId,
      patientName: patient?.fullName ?? 'Unknown patient',
      uhid: patient?.mrn ?? '',
      gender: patient?.gender ?? null,
      age: null,
      admittingDoctorId: admission.admittingDoctorId,
      admittingDoctorName: doctorNames.get(admission.admittingDoctorId) ?? 'Doctor',
      departmentId: admission.departmentId,
      departmentName: admission.departmentId ? departmentNames.get(admission.departmentId) ?? null : null,
      source: admission.source,
      sourceVisitId: admission.sourceVisitId,
      bedId: admission.bedId,
      bedCode: bed?.code ?? 'Bed',
      wardName: bed?.wardName ?? 'Ward',
      roomName: bed?.roomName ?? 'Room',
      status: admission.status,
      reason: admission.reason,
      billId: admission.billId,
      admittedAt: admission.admittedAt.toISOString(),
      dischargedAt: admission.dischargedAt?.toISOString() ?? null,
      dischargeReason: admission.dischargeReason,
      notesCount: admission._count?.notes ?? 0,
      medicationsCount: admission._count?.medicationOrders ?? 0,
      version: admission.version,
      dischargeSummary: summary
        ? {
            id: summary.id,
            admissionId: summary.admissionId,
            finalDiagnosis: summary.finalDiagnosis,
            treatmentGiven: summary.treatmentGiven,
            conditionAtDischarge: summary.conditionAtDischarge,
            followUpAdvice: summary.followUpAdvice,
            medicinesAdvice: summary.medicinesAdvice,
            signedBy: summary.signedBy,
            signedByName: summary.signedByName,
            signedAt: summary.signedAt.toISOString(),
          }
        : undefined,
    };
  },

  async listAdmissions(ctx: AuthedContext, query: ListAdmissionsQuery) {
    // Staff search by the patient's name, MRN or phone as well as the admission number.
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { total, data } = await repo.listAdmissions(ctx.user.branchId, query, matches ? matches.data.map((p) => p.id) : null);

    const [patientMap, doctorMap, bedMap] = await Promise.all([
      patientsService.briefs(ctx, data.map((a) => a.patientId)),
      usersService.names(ctx, data.map((a) => a.admittingDoctorId)),
      bedsService.bedsBriefs(ctx.user.branchId, [...new Set(data.map((a) => a.bedId))]),
    ]);

    if (query.patientId) {
      await auditService.record(ctx, {
        action: 'read',
        entity: 'ipd_admission',
        entityId: query.patientId,
        patientId: query.patientId,
        summary: 'Viewed the admissions of a patient',
      });
    }

    return {
      data: data.map((a) => {
        const patient = patientMap.get(a.patientId);
        const bed = bedMap.get(a.bedId);
        return {
          id: a.id,
          admissionNumber: a.admissionNumber,
          patientId: a.patientId,
          patientName: patient?.fullName ?? 'Unknown patient',
          uhid: patient?.mrn ?? '',
          gender: patient?.gender ?? null,
          age: null,
          admittingDoctorId: a.admittingDoctorId,
          admittingDoctorName: doctorMap.get(a.admittingDoctorId) ?? 'Doctor',
          bedId: a.bedId,
          bedCode: bed?.code ?? 'Bed',
          wardName: bed?.wardName ?? 'Ward',
          roomName: bed?.roomName ?? 'Room',
          status: a.status,
          reason: a.reason,
          admittedAt: a.admittedAt.toISOString(),
          dischargedAt: a.dischargedAt?.toISOString() ?? null,
        };
      }),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  },

  // Closes the old bed assignment and opens the new one in one transaction. The admission moves
  // only if it is still in the bed the user saw, so two transfers at once cannot both win.
  async transferBed(ctx: AuthedContext, id: string, input: TransferIpdBedInput) {
    return prisma.$transaction(async (tx) => {
      const admission = await admissionOrThrow(ctx, id, tx);
      assertOpen(admission, 'A transfer');
      if (admission.bedId === input.toBedId) {
        throw businessRule('SAME_BED', 'The patient is already in this bed.');
      }

      if (!(await repo.moveBed(ctx.user.branchId, id, admission.bedId, input.toBedId, ctx.user.id, tx))) {
        throw conflict('This patient was moved or discharged by someone else. Reload and try again.');
      }
      await bedsService.transfer(
        ctx,
        { fromBedId: admission.bedId, toBedId: input.toBedId, admissionId: admission.id, patientId: admission.patientId, notes: input.notes },
        tx,
      );

      const beds = await bedsService.bedsBriefs(ctx.user.branchId, [admission.bedId, input.toBedId]);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'ipd_admission',
          entityId: id,
          patientId: admission.patientId,
          summary: `Transferred admission ${admission.admissionNumber} from bed ${beds.get(admission.bedId)?.code ?? admission.bedId} to ${beds.get(input.toBedId)?.code ?? input.toBedId}`,
          changes: { bedId: { from: admission.bedId, to: input.toBedId } },
        },
        tx,
      );

      return { data: await this.detail(ctx, await admissionOrThrow(ctx, id, tx)) };
    });
  },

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

  // ---- Running bill -------------------------------------------------------------------------

  // What the stay costs so far: lines already on the running bill (tests, medicines ...), room
  // charges counted from the bed assignments up to now, and the deposit held. Once the bill is
  // final it shows the bill as it was finalised.
  async getRunningBill(ctx: AuthedContext, id: string) {
    const admission = await admissionOrThrow(ctx, id);
    const data = await this.billView(ctx, admission);
    await readAudit(ctx, admission, 'the running bill');
    return { data };
  },

  async billView(ctx: AuthedContext, admission: Admission, db: Db = prisma) {
    const [bill, depositBalanceMinor] = await Promise.all([
      admission.billId ? billingService.runningBill(ctx, admission.billId, db) : Promise.resolve(null),
      billingService.depositBalance(ctx, admission.patientId, db),
    ]);
    const final = bill !== null && bill.status !== 'DRAFT';
    const rooms = await bedsService.chargeableDays(ctx, admission.id, admission.dischargedAt ?? new Date(), db);

    const items = (bill?.items ?? []).filter((i) => final || i.category !== 'ROOM');
    const otherItems = items.filter((i) => i.category !== 'ROOM');
    const itemsTotalMinor = otherItems.reduce((sum, i) => sum + i.totalMinor, 0);
    const roomChargesTotalMinor = final
      ? items.filter((i) => i.category === 'ROOM').reduce((sum, i) => sum + i.totalMinor, 0)
      : rooms.totalMinor;
    const totalMinor = final ? bill.totalMinor : itemsTotalMinor + roomChargesTotalMinor;
    const paidMinor = bill?.paidMinor ?? 0;
    // Before finalising, the deposit that would be used; after, what was used.
    const depositAppliedMinor = final ? bill.depositAppliedMinor : Math.min(depositBalanceMinor, totalMinor);
    const balanceDueMinor = final ? bill.dueMinor : Math.max(0, totalMinor - depositAppliedMinor);

    return {
      admissionId: admission.id,
      patientId: admission.patientId,
      admissionVersion: admission.version,
      billId: admission.billId,
      billNumber: bill?.billNumber ?? null,
      billStatus: bill?.status ?? 'NONE',
      items: otherItems.map((i) => ({ id: i.id, code: i.code, name: i.name, category: i.category, quantity: i.quantity, unitPriceMinor: i.unitPriceMinor, totalMinor: i.totalMinor })),
      itemsTotalMinor,
      roomCharges: rooms.lines.map((l) => ({
        bedCode: l.bedCode,
        bedType: l.bedType,
        wardName: l.wardName,
        from: l.from,
        to: l.to,
        days: l.days,
        dailyRateMinor: l.dailyRateMinor,
        taxPercent: l.taxPercent,
        tariffMissing: l.tariffMissing,
        amountMinor: l.amountMinor,
      })),
      roomChargesTotalMinor,
      estimatedTotalMinor: totalMinor,
      paidMinor,
      depositBalanceMinor,
      depositAppliedMinor,
      balanceDueMinor,
    };
  },

  // Finalises the running bill with the room charges up to now and uses the deposit on it, inside
  // the caller's transaction. Returns the bill as finalised.
  async finaliseInTx(ctx: AuthedContext, admission: Admission, tx: Db) {
    let billId = admission.billId;
    if (!billId) {
      billId = await billingService.createRunningBill(ctx, { patientId: admission.patientId, note: `Inpatient stay ${admission.admissionNumber}` }, tx);
      await repo.updateAdmission(admission.id, { billId, updatedBy: ctx.user.id }, tx);
    }
    let bill = await billingService.runningBill(ctx, billId, tx);
    if (bill.status === 'CANCELLED') {
      throw businessRule('BILL_CANCELLED', 'The bill of this stay was cancelled. Ask billing to make a new one before discharge.');
    }
    if (bill.status === 'DRAFT') {
      const rooms = await bedsService.chargeableDays(ctx, admission.id, new Date(), tx);
      bill = await billingService.finaliseRunningBill(ctx, billId, roomBillLines(rooms.lines), tx);
    }
    const appliedNow = await billingService.applyDeposit(ctx, billId, tx);
    if (appliedNow > 0) bill = await billingService.runningBill(ctx, billId, tx);
    return { bill, appliedNow };
  },

  // Step two of discharge: the final bill, with the deposit applied. Needs the signed summary.
  async finaliseBill(ctx: AuthedContext, id: string, input: FinaliseIpdBillInput) {
    return prisma.$transaction(async (tx) => {
      if (!(await repo.claimOpenAdmission(ctx.user.branchId, id, input.version, { updatedBy: ctx.user.id }, tx))) await claimFailed(ctx, id, tx);
      const admission = await admissionOrThrow(ctx, id, tx);
      if (!admission.dischargeSummary) {
        throw businessRule('DISCHARGE_SUMMARY_REQUIRED', 'The doctor must sign the discharge summary before the final bill.');
      }
      const { bill } = await this.finaliseInTx(ctx, admission, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'ipd_admission',
          entityId: id,
          patientId: admission.patientId,
          summary: `Final bill ${bill.billNumber} of ${rupees(bill.totalMinor)} for admission ${admission.admissionNumber}; deposit used ${rupees(bill.depositAppliedMinor)}, balance ${rupees(bill.dueMinor)}`,
        },
        tx,
      );
      return { data: await this.billView(ctx, await admissionOrThrow(ctx, id, tx), tx) };
    });
  },

  // ---- For reports (read-only counts and links, no patient data) ----------------------------

  async countMovements(ctx: AuthedContext, range: { start: Date; end: Date }) {
    return repo.countMovements(ctx.user.branchId, range);
  },

  async billLinks(ctx: AuthedContext, billIds: string[]) {
    return billIds.length > 0 ? repo.billLinks(ctx.user.branchId, billIds) : [];
  },

  // ---- Discharge summary and discharge ------------------------------------------------------

  async saveDischargeSummary(ctx: AuthedContext, admissionId: string, input: CreateIpdDischargeSummaryInput) {
    const admission = await admissionOrThrow(ctx, admissionId);
    assertOpen(admission, 'Changing the discharge summary');

    return prisma.$transaction(async (tx) => {
      const summary = await repo.upsertDischargeSummary(
        {
          ...scope(ctx),
          ...stamp(ctx),
          admissionId,
          finalDiagnosis: input.finalDiagnosis,
          treatmentGiven: input.treatmentGiven,
          conditionAtDischarge: input.conditionAtDischarge,
          followUpAdvice: input.followUpAdvice ?? null,
          medicinesAdvice: input.medicinesAdvice ?? null,
          signedBy: ctx.user.id,
          signedByName: ctx.user.name,
          signedAt: new Date(),
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: admission.dischargeSummary ? 'update' : 'create',
          entity: 'ipd_discharge_summary',
          entityId: summary.id,
          patientId: admission.patientId,
          summary: `Signed the discharge summary of admission ${admission.admissionNumber}`,
        },
        tx,
      );
      return {
        data: {
          id: summary.id,
          admissionId: summary.admissionId,
          finalDiagnosis: summary.finalDiagnosis,
          treatmentGiven: summary.treatmentGiven,
          conditionAtDischarge: summary.conditionAtDischarge,
          followUpAdvice: summary.followUpAdvice,
          medicinesAdvice: summary.medicinesAdvice,
          signedBy: summary.signedBy,
          signedByName: summary.signedByName,
          signedAt: summary.signedAt.toISOString(),
        },
      };
    });
  },

  // Discharge order: signed summary, final bill, deposit applied, clearance. All in one
  // transaction on the version the user loaded, so two clicks cannot discharge twice. A balance
  // still unpaid needs a reason from someone with ipd.discharge.clear (the route requires it).
  // Clearance releases the bed to cleaning.
  async discharge(ctx: AuthedContext, id: string, input: DischargeIpdAdmissionInput) {
    return prisma.$transaction(async (tx) => {
      if (!(await repo.claimOpenAdmission(ctx.user.branchId, id, input.version, { updatedBy: ctx.user.id }, tx))) await claimFailed(ctx, id, tx);
      const admission = await admissionOrThrow(ctx, id, tx);

      if (!admission.dischargeSummary) {
        throw businessRule('DISCHARGE_SUMMARY_REQUIRED', 'The doctor must sign the discharge summary before the patient is discharged.');
      }

      const { bill } = await this.finaliseInTx(ctx, admission, tx);
      const reason = input.unpaidReason?.trim() || null;
      if (bill.dueMinor > 0 && !reason) {
        throw new AppError(
          422,
          'UNPAID_BALANCE',
          `${rupees(bill.dueMinor)} is still unpaid on ${bill.billNumber}. Take the payment at billing, or record why the patient is cleared anyway.`,
          { billId: bill.id, billNumber: bill.billNumber, dueMinor: bill.dueMinor },
        );
      }

      const dischargedAt = new Date();
      await bedsService.release(ctx, { bedId: admission.bedId, admissionId: admission.id, patientId: admission.patientId, releasedAt: dischargedAt }, tx);
      await repo.updateAdmission(
        id,
        {
          status: 'DISCHARGED',
          dischargedAt,
          dischargedBy: ctx.user.id,
          dischargeReason: bill.dueMinor > 0 ? reason : null,
          updatedBy: ctx.user.id,
        },
        tx,
      );

      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'ipd_admission',
          entityId: id,
          patientId: admission.patientId,
          summary:
            bill.dueMinor > 0
              ? `Discharged admission ${admission.admissionNumber} with ${rupees(bill.dueMinor)} unpaid on ${bill.billNumber}: ${reason}`
              : `Discharged admission ${admission.admissionNumber}; ${bill.billNumber} paid in full`,
          changes: { status: { from: 'ADMITTED', to: 'DISCHARGED' } },
        },
        tx,
      );

      return { data: await this.detail(ctx, await admissionOrThrow(ctx, id, tx)) };
    });
  },
};
