import { auditService } from '../../audit/index.ts';
import { businessRule, conflict } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { bedsService } from '../beds/index.ts';
import { billingService } from '../billing/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { ipdRepository as repo } from './ipd.repository.ts';
import type { CreateIpdAdmissionInput, ListAdmissionsQuery, TransferIpdBedInput } from './ipd.schemas.ts';
import { admissionOrThrow, assertOpen, rupees, scope, stamp, type Admission } from './ipd.shared.ts';

export const admissionsService = {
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

  // ---- For reports (read-only counts and links, no patient data) ----------------------------

  async countMovements(ctx: AuthedContext, range: { start: Date; end: Date }) {
    return repo.countMovements(ctx.user.branchId, range);
  },

  async billLinks(ctx: AuthedContext, billIds: string[]) {
    return billIds.length > 0 ? repo.billLinks(ctx.user.branchId, billIds) : [];
  },
};
