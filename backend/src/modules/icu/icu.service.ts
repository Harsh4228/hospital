import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn, todayIn } from '../../common/time-zone.ts';
import { prisma } from '../../database/client.ts';
import type { IcuFlowsheetEntry } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { bedsService } from '../beds/index.ts';
import { ipdService } from '../ipd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { icuRepository as repo } from './icu.repository.ts';
import type { CreateEntryInput } from './icu.schemas.ts';

// Normal adult ranges. A reading outside is flagged with a word on the chart, never blocked.
export const NORMAL_RANGES = {
  heartRate: [60, 100],
  systolic: [90, 140],
  diastolic: [60, 90],
  map: [65, 110],
  spo2: [94, 100],
  respRate: [12, 20],
  temperatureC: [36, 38],
  gcs: [15, 15],
} as const;

type Flagged = keyof typeof NORMAL_RANGES;

// Mean arterial pressure, rounded: (2 × diastolic + systolic) / 3.
export function meanArterialPressure(systolic: number | null, diastolic: number | null) {
  if (systolic === null || diastolic === null) return null;
  return Math.round((2 * diastolic + systolic) / 3);
}

export function flagsFor(values: Partial<Record<Flagged, number | null>>) {
  const flags: Partial<Record<Flagged, 'LOW' | 'HIGH'>> = {};
  for (const key of Object.keys(NORMAL_RANGES) as Flagged[]) {
    const v = values[key];
    if (v === null || v === undefined) continue;
    const [lo, hi] = NORMAL_RANGES[key];
    if (v < lo) flags[key] = 'LOW';
    else if (v > hi) flags[key] = 'HIGH';
  }
  return flags;
}

function toEntry(e: IcuFlowsheetEntry, names: Map<string, string>) {
  const temperatureC = e.temperatureC === null ? null : Number(e.temperatureC);
  const map = meanArterialPressure(e.systolic, e.diastolic);
  return {
    id: e.id,
    recordedAt: e.recordedAt,
    heartRate: e.heartRate,
    systolic: e.systolic,
    diastolic: e.diastolic,
    map,
    spo2: e.spo2,
    respRate: e.respRate,
    temperatureC,
    gcs: e.gcs,
    urineMl: e.urineMl,
    ventMode: e.ventMode,
    fio2: e.fio2,
    peep: e.peep,
    tidalVolumeMl: e.tidalVolumeMl,
    ventRate: e.ventRate,
    note: e.note,
    flags: flagsFor({ heartRate: e.heartRate, systolic: e.systolic, diastolic: e.diastolic, map, spo2: e.spo2, respRate: e.respRate, temperatureC, gcs: e.gcs }),
    enteredInError: e.enteredInError,
    errorReason: e.errorReason,
    recordedBy: e.createdBy ? (names.get(e.createdBy) ?? null) : null,
    createdAt: e.createdAt,
    version: e.version,
  };
}

async function staffNames(ctx: AuthedContext, rows: IcuFlowsheetEntry[]) {
  const ids = [...new Set(rows.map((r) => r.createdBy).filter((id): id is string => !!id))];
  return ids.length ? usersService.names(ctx, ids) : new Map<string, string>();
}

// The admission must exist; charting also needs it still open.
async function admissionFor(ctx: AuthedContext, admissionId: string, forWrite: boolean) {
  const admission = await ipdService.admissionBrief(ctx, admissionId);
  if (forWrite && admission.status !== 'ADMITTED') throw businessRule('NOT_ADMITTED', 'This patient has been discharged. The chart is closed.');
  return admission;
}

export const icuService = {
  // Patients in ICU beds now, with their last charted hour.
  async listPatients(ctx: AuthedContext) {
    const { data: beds } = await bedsService.listBeds(ctx, { bedType: 'ICU' });
    const occupied = beds.filter((b) => b.occupant);
    const latest = await repo.latestFor(ctx.user.branchId, occupied.map((b) => b.occupant!.admissionId));
    const byAdmission = new Map(latest.map((e) => [e.admissionId, e]));
    const names = await staffNames(ctx, latest);
    await auditService.record(ctx, { action: 'read', entity: 'icu_patient_list', entityId: ctx.user.branchId, summary: `Viewed the ICU patient list (${occupied.length} patients)` });
    return {
      totalBeds: beds.length,
      patients: occupied.map((b) => {
        const last = byAdmission.get(b.occupant!.admissionId);
        return {
          admissionId: b.occupant!.admissionId,
          patient: { id: b.occupant!.patientId, mrn: b.occupant!.uhid, fullName: b.occupant!.patientName },
          wardName: b.wardName,
          bedCode: b.code,
          admittedAt: b.occupant!.admittedAt,
          lastEntry: last ? toEntry(last, names) : null,
        };
      }),
    };
  },

  async flowsheet(ctx: AuthedContext, admissionId: string, date?: string) {
    const admission = await admissionFor(ctx, admissionId, false);
    const hospital = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const day = date ?? todayIn(hospital.timezone);
    const { start, end } = dayRangeIn(hospital.timezone, day);
    const [rows, patient] = await Promise.all([repo.listRange(ctx.user.branchId, admissionId, start, end), patientsService.brief(ctx, admission.patientId)]);
    const names = await staffNames(ctx, rows);
    const entries = rows.map((r) => toEntry(r, names));
    const valid = entries.filter((e) => !e.enteredInError);
    await auditService.record(ctx, { action: 'read', entity: 'icu_flowsheet', entityId: admissionId, patientId: admission.patientId, summary: `Viewed ICU chart for ${day}` });
    return {
      date: day,
      timezone: hospital.timezone,
      admission: { id: admission.id, admissionNumber: admission.admissionNumber, status: admission.status, wardName: admission.wardName, bedCode: admission.bedCode },
      patient: { id: patient.id, mrn: patient.mrn, fullName: patient.fullName },
      entries,
      totals: { urineMl: valid.reduce((t, e) => t + (e.urineMl ?? 0), 0), hoursCharted: new Set(valid.map((e) => e.recordedAt.toISOString().slice(0, 13))).size },
      ranges: NORMAL_RANGES,
    };
  },

  async addEntry(ctx: AuthedContext, admissionId: string, input: CreateEntryInput) {
    const admission = await admissionFor(ctx, admissionId, true);
    const now = new Date();
    if (input.recordedAt.getTime() > now.getTime() + 15 * 60_000) throw businessRule('FUTURE_TIME', 'The chart time cannot be in the future.');
    if (input.recordedAt.getTime() < now.getTime() - 48 * 3_600_000) throw businessRule('TOO_LATE', 'Entries older than 48 hours cannot be added. Write a note instead.');
    const row = await prisma.$transaction(async (tx) => {
      const created = await repo.create(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
          patientId: admission.patientId,
          admissionId,
          ...input,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'icu_flowsheet', entityId: created.id, patientId: admission.patientId, summary: `Charted ICU observations for ${input.recordedAt.toISOString()}` }, tx);
      return created;
    });
    return toEntry(row, new Map([[ctx.user.id, ctx.user.name]]));
  },

  async markError(ctx: AuthedContext, admissionId: string, entryId: string, input: { version: number; reason: string }) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await repo.find(ctx.user.branchId, admissionId, entryId, tx);
      if (!before) throw notFound('ICU chart entry');
      assertVersion('ICU chart entry', before, input.version);
      if (before.enteredInError) throw businessRule('ALREADY_IN_ERROR', 'This entry is already marked entered in error.');
      const after = await repo.markError(entryId, { errorReason: input.reason, errorBy: ctx.user.id, errorAt: new Date() }, input.version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'icu_flowsheet', entityId: entryId, patientId: before.patientId, summary: `Marked ICU chart entry entered in error: ${input.reason}`, changes: { enteredInError: { from: false, to: true } } }, tx);
      return after;
    });
    return toEntry(row, await staffNames(ctx, [row]));
  },
};
