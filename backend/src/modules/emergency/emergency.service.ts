import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { bedsService } from '../beds/index.ts';
import { ipdService } from '../ipd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import { emergencyRepository as repo, type EmergencyCaseRow } from './emergency.repository.ts';
import { mlcRepository } from './mlc.repository.ts';
import type {
  AdmitEmergencyCaseInput,
  CompleteEmergencyDetailsInput,
  CreateEmergencyCaseInput,
  CreateEmergencyNoteInput,
  ListEmergencyCasesQuery,
  MarkEmergencyNoteErrorInput,
  NurseTasksQuery,
  UpdateEmergencyStatusInput,
  UpdateEmergencyTriageInput,
} from './emergency.schemas.ts';
import { DEFAULT_VITALS_INTERVAL_HOURS, SHIFT_HOURS, currentShift, dosesDue, shiftWindow, vitalsDue } from './nurse-tasks.ts';
import { canMove, isOpen, waitOf } from './triage.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

type CaseRow = Omit<EmergencyCaseRow, 'notes'>;
type Brief = { mrn: string; fullName: string } | undefined;

function toSummary(c: CaseRow, patient: Brief, names: Map<string, string>, now: Date, mlcCases: Set<string> = new Set()) {
  return {
    id: c.id,
    caseNumber: c.caseNumber,
    version: c.version,
    patientId: c.patientId,
    patientName: patient?.fullName ?? 'Patient',
    mrn: patient?.mrn ?? '',
    detailsIncomplete: c.detailsIncomplete,
    arrivalTime: c.arrivalTime.toISOString(),
    triageLevel: c.triageLevel,
    ...waitOf(c, now),
    chiefComplaint: c.chiefComplaint,
    assignedDoctorId: c.assignedDoctorId,
    assignedDoctorName: c.assignedDoctorId ? (names.get(c.assignedDoctorId) ?? null) : null,
    status: c.status,
    treatmentStartedAt: c.treatmentStartedAt?.toISOString() ?? null,
    disposition: c.disposition,
    dischargedAt: c.dischargedAt?.toISOString() ?? null,
    admissionId: c.admissionId,
    isMlc: mlcCases.has(c.id),
  };
}

function toNote(n: EmergencyCaseRow['notes'][number], names: Map<string, string>) {
  return {
    id: n.id,
    caseId: n.caseId,
    version: n.version,
    note: n.note,
    authorId: n.authorId,
    authorName: n.authorName,
    createdAt: n.createdAt.toISOString(),
    isEnteredInError: n.isEnteredInError,
    errorReason: n.errorReason,
    errorMarkedByName: n.errorMarkedBy ? (names.get(n.errorMarkedBy) ?? null) : null,
    errorMarkedAt: n.errorMarkedAt?.toISOString() ?? null,
  };
}

async function caseOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const c = await repo.findCaseById(ctx.user.branchId, id, db);
  if (!c) throw notFound('Emergency case');
  return c;
}

function assertOpen(c: { status: string }) {
  if (!isOpen(c.status)) {
    throw businessRule('CASE_CLOSED', 'This emergency case is closed. Register a new case if the patient has come back.');
  }
}

export const emergencyService = {
  // For the front desk enquiry: is the patient in Emergency now? No clinical detail; the caller audits.
  async currentLocation(ctx: AuthedContext, patientId: string) {
    const c = await repo.findOpenForPatient(ctx.user.branchId, patientId);
    return c ? { caseId: c.id, caseNumber: c.caseNumber, status: c.status as 'WAITING' | 'IN_TREATMENT', arrivalTime: c.arrivalTime.toISOString() } : null;
  },

  // The live board: most urgent first, then the longest wait; patients past their target are flagged.
  async listCases(ctx: AuthedContext, query: ListEmergencyCasesQuery) {
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { total, data } = await repo.listCases(ctx.user.branchId, query, matches ? matches.data.map((p) => p.id) : null);
    const [patients, names, mlcCases] = await Promise.all([
      patientsService.briefs(ctx, data.map((c) => c.patientId)),
      usersService.names(ctx, data.map((c) => c.assignedDoctorId)),
      mlcRepository.caseIdsWithMlc(ctx.user.branchId, data.map((c) => c.id)),
    ]);
    const now = new Date();
    return toPage(data.map((c) => toSummary(c, patients.get(c.patientId), names, now, mlcCases)), total, query);
  },

  // Quick registration, in seconds: an existing patient, or a new one with whatever is known.
  async createCase(ctx: AuthedContext, input: CreateEmergencyCaseInput) {
    const existing = input.patientId ? await patientsService.brief(ctx, input.patientId) : null;

    const id = await prisma.$transaction(async (tx) => {
      const caseNumber = await settingsService.nextId(ctx, 'emergency_case', tx);
      const np = input.newPatient;
      const patient =
        existing ??
        (await patientsService.registerEmergency(
          ctx,
          {
            firstName: np!.firstName,
            lastName: np!.lastName,
            gender: np!.gender,
            ageYears: np!.ageYears,
            phone: np!.phone,
            placeholderName: `Unknown ${caseNumber}`,
          },
          tx,
        ));
      // Details are incomplete until the desk has a real name, and for a new patient also a phone.
      const detailsIncomplete = !existing && (!np!.firstName || !np!.phone);

      const created = await repo.createCase(
        {
          ...scope(ctx),
          ...stamp(ctx),
          caseNumber,
          patientId: patient.id,
          chiefComplaint: input.chiefComplaint,
          triageLevel: input.triageLevel,
          triageNotes: input.triageNotes,
          triagedAt: new Date(),
          triagedBy: ctx.user.id,
          status: 'WAITING',
          detailsIncomplete,
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'emergency_case',
          entityId: created.id,
          patientId: patient.id,
          summary: `Registered emergency case ${caseNumber} for ${patient.fullName} (${patient.mrn}), triage level ${input.triageLevel}${detailsIncomplete ? ', details incomplete' : ''}`,
        },
        tx,
      );
      return created.id;
    });
    return this.getCase(ctx, id);
  },

  async getCase(ctx: AuthedContext, id: string) {
    const c = await caseOrThrow(ctx, id);
    const [patients, names, mlcCases] = await Promise.all([
      patientsService.briefs(ctx, [c.patientId]),
      usersService.names(ctx, [c.assignedDoctorId, c.triagedBy, ...c.notes.map((n) => n.errorMarkedBy)]),
      mlcRepository.caseIdsWithMlc(ctx.user.branchId, [c.id]),
    ]);
    const patient = patients.get(c.patientId);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'emergency_case',
      entityId: id,
      patientId: c.patientId,
      summary: `Viewed emergency case ${c.caseNumber} of ${patient?.fullName ?? 'patient'}`,
    });
    return {
      data: {
        ...toSummary(c, patient, names, new Date(), mlcCases),
        triageNotes: c.triageNotes,
        triagedAt: c.triagedAt?.toISOString() ?? null,
        triagedByName: c.triagedBy ? (names.get(c.triagedBy) ?? null) : null,
        dispositionNotes: c.dispositionNotes,
        notes: c.notes.map((n) => toNote(n, names)),
      },
    };
  },

  // The desk completes a quick registration once the patient is identified.
  async completeDetails(ctx: AuthedContext, id: string, input: CompleteEmergencyDetailsInput) {
    const c = await caseOrThrow(ctx, id);
    assertVersion('emergency case', c, input.version);
    const profile = await patientsService.getProfile(ctx, c.patientId);
    const { version, ...details } = input;
    const update: Parameters<typeof patientsService.update>[2] = {
      firstName: details.firstName,
      lastName: details.lastName,
      gender: details.gender,
      ...(details.phone ? { phone: details.phone } : {}),
      ...(details.dateOfBirth ? { dateOfBirth: details.dateOfBirth } : {}),
      ...(details.ageYears !== undefined ? { ageYears: details.ageYears } : {}),
      version: profile.version,
    };
    await patientsService.update(ctx, c.patientId, update);
    const stillIncomplete = !details.phone && !profile.phone;
    await prisma.$transaction(async (tx) => {
      await repo.updateCase(id, { detailsIncomplete: stillIncomplete, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'emergency_case',
          entityId: id,
          patientId: c.patientId,
          summary: `Completed patient details on emergency case ${c.caseNumber}${stillIncomplete ? ' (phone still missing)' : ''}`,
        },
        tx,
      );
    });
    return this.getCase(ctx, id);
  },

  async updateTriage(ctx: AuthedContext, id: string, input: UpdateEmergencyTriageInput) {
    const c = await caseOrThrow(ctx, id);
    assertOpen(c);
    assertVersion('emergency case', c, input.version);
    await prisma.$transaction(async (tx) => {
      await repo.updateCase(
        id,
        { triageLevel: input.triageLevel, triageNotes: input.triageNotes ?? c.triageNotes, triagedAt: new Date(), triagedBy: ctx.user.id, updatedBy: ctx.user.id },
        input.version,
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'emergency_case',
          entityId: id,
          patientId: c.patientId,
          summary: `Triage of emergency case ${c.caseNumber} changed from level ${c.triageLevel} to ${input.triageLevel}`,
          changes: { triageLevel: { from: c.triageLevel, to: input.triageLevel } },
        },
        tx,
      );
    });
    return this.getCase(ctx, id);
  },

  // Notes are only ever added. A wrong one is marked entered in error, never edited or deleted.
  async addNote(ctx: AuthedContext, id: string, input: CreateEmergencyNoteInput) {
    const c = await caseOrThrow(ctx, id);
    const note = await prisma.$transaction(async (tx) => {
      const created = await repo.createNote({ ...scope(ctx), ...stamp(ctx), caseId: id, note: input.note, authorId: ctx.user.id, authorName: ctx.user.name }, tx);
      await auditService.record(
        ctx,
        { action: 'create', entity: 'emergency_note', entityId: created.id, patientId: c.patientId, summary: `Added a note to emergency case ${c.caseNumber}` },
        tx,
      );
      return created;
    });
    return { data: toNote(note, new Map()) };
  },

  async markNoteError(ctx: AuthedContext, id: string, noteId: string, input: MarkEmergencyNoteErrorInput) {
    const c = await caseOrThrow(ctx, id);
    const note = await repo.findNote(id, noteId);
    if (!note) throw notFound('Note');
    if (note.isEnteredInError) throw businessRule('ALREADY_IN_ERROR', 'This note is already marked as entered in error.');
    assertVersion('note', note, input.version);
    const updated = await prisma.$transaction(async (tx) => {
      const row = await repo.markNoteError(noteId, { errorReason: input.reason, errorMarkedBy: ctx.user.id, errorMarkedAt: new Date() }, input.version, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'emergency_note',
          entityId: noteId,
          patientId: c.patientId,
          summary: `Marked a note on emergency case ${c.caseNumber} as entered in error: ${input.reason}`,
        },
        tx,
      );
      return row;
    });
    return { data: toNote(updated, new Map([[ctx.user.id, ctx.user.name]])) };
  },

  // WAITING -> IN_TREATMENT -> DISCHARGED / TRANSFERRED. Admission has its own route.
  async updateStatus(ctx: AuthedContext, id: string, input: UpdateEmergencyStatusInput) {
    const c = await caseOrThrow(ctx, id);
    if (!canMove(c.status, input.status)) {
      throw businessRule('INVALID_STATUS_CHANGE', `A case that is ${c.status.toLowerCase().replace('_', ' ')} cannot move to ${input.status.toLowerCase().replace('_', ' ')}.`);
    }
    assertVersion('emergency case', c, input.version);
    const now = new Date();
    const ending = input.status !== 'IN_TREATMENT';
    // The treating doctor is a doctor: the one chosen, or the user when they are one. A nurse or
    // an administrator starting treatment does not become the patient's doctor.
    let doctorId = c.assignedDoctorId;
    if (input.status === 'IN_TREATMENT') {
      if (input.doctorId) {
        if (!(await staffService.isDoctorLogin(ctx, input.doctorId))) {
          throw businessRule('NOT_A_DOCTOR', 'Choose a doctor with a login to treat the patient.');
        }
        doctorId = input.doctorId;
      } else if (!doctorId && (await staffService.isDoctorLogin(ctx, ctx.user.id))) {
        doctorId = ctx.user.id;
      }
    }
    await prisma.$transaction(async (tx) => {
      await repo.updateCase(
        id,
        {
          status: input.status,
          ...(input.status === 'IN_TREATMENT' ? { treatmentStartedAt: c.treatmentStartedAt ?? now, assignedDoctorId: doctorId } : {}),
          ...(ending ? { disposition: input.disposition, dispositionNotes: input.dispositionNotes, dischargedAt: now } : {}),
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'emergency_case',
          entityId: id,
          patientId: c.patientId,
          summary: `Emergency case ${c.caseNumber} moved from ${c.status} to ${input.status}${input.disposition ? ` (${input.disposition})` : ''}`,
          changes: { status: { from: c.status, to: input.status } },
        },
        tx,
      );
    });
    return this.getCase(ctx, id);
  },

  // Admission goes through IPD, which assigns the bed; the case then closes as ADMITTED.
  async admit(ctx: AuthedContext, id: string, input: AdmitEmergencyCaseInput) {
    const c = await caseOrThrow(ctx, id);
    if (!canMove(c.status, 'ADMITTED')) {
      throw businessRule('INVALID_STATUS_CHANGE', 'Only a waiting or in-treatment case can be admitted.');
    }
    assertVersion('emergency case', c, input.version);

    const admission = await ipdService.admit(ctx, {
      patientId: c.patientId,
      admittingDoctorId: input.admittingDoctorId,
      departmentId: input.departmentId,
      bedId: input.bedId,
      reason: input.reason,
      source: 'EMERGENCY',
      sourceVisitId: c.id,
    });
    const { id: admissionId, admissionNumber } = admission.data;

    await prisma.$transaction(async (tx) => {
      await repo.updateCase(
        id,
        { status: 'ADMITTED', admissionId, disposition: `Admitted as ${admissionNumber}`, dischargedAt: new Date(), updatedBy: ctx.user.id },
        input.version,
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'emergency_case',
          entityId: id,
          patientId: c.patientId,
          summary: `Emergency case ${c.caseNumber} admitted as ${admissionNumber}`,
          changes: { status: { from: c.status, to: 'ADMITTED' } },
        },
        tx,
      );
    });
    return this.getCase(ctx, id);
  },

  // ---- Nursing ----------------------------------------------------------------

  // Doses due and vitals due for every inpatient, by ward, for one shift. Derived from IPD
  // medication orders and charted doses, and from the last vitals reading; nothing is stored.
  async nurseTasks(ctx: AuthedContext, query: NurseTasksQuery) {
    const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const now = new Date();
    const running = currentShift(timezone, now);
    const shift = query.shift ?? running.shift;
    const date = query.date ?? (shift === running.shift ? running.date : todayIn(timezone, now));
    const window = shiftWindow(timezone, shift, date);

    const [admissions, wards] = await Promise.all([
      ipdService.listAdmissions(ctx, { status: 'ADMITTED', page: 1, pageSize: 100 }),
      bedsService.listWards(ctx),
    ]);
    const beds = await bedsService.bedsBriefs(
      ctx.user.branchId,
      admissions.data.map((a) => a.bedId),
    );
    const inWard = admissions.data.filter((a) => !query.wardId || beds.get(a.bedId)?.wardId === query.wardId);

    const patients = await Promise.all(
      inWard.map(async (a) => {
        const [meds, vitals] = await Promise.all([
          ipdService.listMedications(ctx, a.id),
          patientsService.listVitals(ctx, a.patientId, { page: 1, pageSize: 1 }),
        ]);
        const lastVitalsAt = vitals.data[0]?.recordedAt ?? null;
        const { doses, unscheduled } = dosesDue(meds.data, timezone, window, now);
        const bed = beds.get(a.bedId);
        return {
          wardId: bed?.wardId ?? null,
          wardName: bed?.wardName ?? a.wardName,
          admissionId: a.id,
          admissionNumber: a.admissionNumber,
          patientId: a.patientId,
          patientName: a.patientName,
          mrn: a.uhid,
          bedCode: bed?.code ?? a.bedCode,
          doses,
          unscheduled,
          vitals: {
            lastRecordedAt: lastVitalsAt ? new Date(lastVitalsAt).toISOString() : null,
            intervalHours: DEFAULT_VITALS_INTERVAL_HOURS,
            due: vitalsDue(lastVitalsAt ? new Date(lastVitalsAt) : new Date(a.admittedAt), DEFAULT_VITALS_INTERVAL_HOURS, window, now),
          },
        };
      }),
    );

    await Promise.all(
      patients.map((p) =>
        auditService.record(ctx, { action: 'read', entity: 'nurse_tasks', entityId: p.admissionId, patientId: p.patientId, summary: `Viewed nurse tasks for ${p.admissionNumber}` }),
      ),
    );

    const byWard = new Map<string, { wardId: string | null; wardName: string; patients: typeof patients }>();
    for (const p of patients.sort((a, b) => a.bedCode.localeCompare(b.bedCode))) {
      const key = p.wardId ?? p.wardName;
      if (!byWard.has(key)) byWard.set(key, { wardId: p.wardId, wardName: p.wardName, patients: [] });
      byWard.get(key)!.patients.push(p);
    }

    return {
      data: {
        shift,
        shiftLabel: SHIFT_HOURS[shift].label,
        date,
        shiftStart: window.start.toISOString(),
        shiftEnd: window.end.toISOString(),
        wards: wards.data.map((w) => ({ id: w.id, name: w.name })),
        groups: [...byWard.values()].sort((a, b) => a.wardName.localeCompare(b.wardName)),
      },
    };
  },
};
