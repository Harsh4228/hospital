import { randomUUID } from 'node:crypto';
import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { detectFileType, fileStorage } from '../../common/file-storage.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { AssetsAsset, AssetsBreakdown, AssetsCalibration, AssetsPmSchedule, AssetsPmVisit } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { assetsRepository as repo } from './assets.repository.ts';
import type {
  CreateAssetInput,
  CreateScheduleInput,
  DueQuery,
  ListAssetsQuery,
  ListBreakdownsQuery,
  RecordCalibrationInput,
  RecordVisitInput,
  ReportBreakdownInput,
  ResolveBreakdownInput,
  UpdateAssetInput,
  UpdateScheduleInput,
} from './assets.schemas.ts';

const DAY = 86_400_000;
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY);
const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY);

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

// ---- Rules -------------------------------------------------------------------------------------

export interface Depreciation {
  annualPaise: number;
  accumulatedPaise: number;
  bookValuePaise: number;
  // Fraction of the useful life used, 0 to 1.
  lifeUsed: number;
  fullyDepreciatedOn: string;
}

// Straight-line depreciation on a day: (cost - salvage) spread evenly over the useful life from
// the purchase date, never below the salvage value. Null without a purchase date or useful life.
export function straightLineDepreciation(
  asset: Pick<AssetsAsset, 'costPaise' | 'salvagePaise' | 'usefulLifeYears' | 'purchaseDate'>,
  day: string,
): Depreciation | null {
  if (!asset.purchaseDate || !asset.usefulLifeYears) return null;
  const depreciable = Math.max(0, asset.costPaise - asset.salvagePaise);
  const lifeDays = asset.usefulLifeYears * 365;
  const elapsed = Math.max(0, daysBetween(asset.purchaseDate, dayDate(day)));
  const lifeUsed = Math.min(1, elapsed / lifeDays);
  const accumulatedPaise = Math.round(depreciable * lifeUsed);
  return {
    annualPaise: Math.round(depreciable / asset.usefulLifeYears),
    accumulatedPaise,
    bookValuePaise: asset.costPaise - accumulatedPaise,
    lifeUsed: Math.round(lifeUsed * 1000) / 1000,
    fullyDepreciatedOn: isoDay(addDays(asset.purchaseDate, lifeDays))!,
  };
}

// The next PM falls one frequency after the visit.
export const nextDueAfter = (doneOn: string, frequencyDays: number) => isoDay(addDays(dayDate(doneOn), frequencyDays))!;

export const downtimeMinutes = (reportedAt: Date, resolvedAt: Date) => Math.max(0, Math.round((resolvedAt.getTime() - reportedAt.getTime()) / 60_000));

// ---- Shapes ------------------------------------------------------------------------------------

async function today(ctx: AuthedContext) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  return todayIn(timezone);
}

type Names = Map<string, string>;
type AssetRef = Pick<AssetsAsset, 'id' | 'assetTag' | 'name' | 'status' | 'departmentId'>;

function toAsset(a: AssetsAsset, day: string, departments: Names) {
  return {
    id: a.id,
    assetTag: a.assetTag,
    name: a.name,
    category: a.category,
    make: a.make,
    model: a.model,
    serialNumber: a.serialNumber,
    department: a.departmentId ? { id: a.departmentId, name: departments.get(a.departmentId) ?? null } : null,
    location: a.location,
    supplier: a.supplier,
    purchaseDate: isoDay(a.purchaseDate),
    costPaise: a.costPaise,
    salvagePaise: a.salvagePaise,
    usefulLifeYears: a.usefulLifeYears,
    warrantyEndsOn: isoDay(a.warrantyEndsOn),
    amcEndsOn: isoDay(a.amcEndsOn),
    underWarranty: !!a.warrantyEndsOn && isoDay(a.warrantyEndsOn)! >= day,
    underAmc: !!a.amcEndsOn && isoDay(a.amcEndsOn)! >= day,
    status: a.status,
    condemnedAt: a.condemnedAt,
    condemnReason: a.condemnReason,
    depreciation: straightLineDepreciation(a, day),
    createdAt: a.createdAt,
    version: a.version,
  };
}

const toAssetRef = (a: AssetRef) => ({ id: a.id, assetTag: a.assetTag, name: a.name, status: a.status });

function toSchedule(s: AssetsPmSchedule & { asset: AssetRef }, day: string) {
  const due = isoDay(s.nextDueOn)!;
  return {
    id: s.id,
    asset: toAssetRef(s.asset),
    title: s.title,
    frequencyDays: s.frequencyDays,
    nextDueOn: due,
    lastDoneOn: isoDay(s.lastDoneOn),
    checklist: (s.checklist as string[] | null) ?? [],
    isActive: s.isActive,
    overdue: s.isActive && due < day,
    daysUntilDue: daysBetween(dayDate(day), s.nextDueOn),
    version: s.version,
  };
}

function toVisit(v: AssetsPmVisit, names: Names) {
  return {
    id: v.id,
    scheduleId: v.scheduleId,
    doneOn: isoDay(v.doneOn)!,
    results: (v.results as { item: string; ok: boolean }[] | null) ?? [],
    vendor: v.vendor,
    costPaise: v.costPaise,
    notes: v.notes,
    recordedBy: v.createdBy ? { id: v.createdBy, name: names.get(v.createdBy) ?? null } : null,
    createdAt: v.createdAt,
  };
}

function toBreakdown(b: AssetsBreakdown & { asset: AssetRef }, names: Names) {
  return {
    id: b.id,
    asset: toAssetRef(b.asset),
    description: b.description,
    status: b.status,
    reportedAt: b.reportedAt,
    reportedBy: { id: b.reportedBy, name: names.get(b.reportedBy) ?? null },
    assignedTo: b.assignedTo,
    assignedAt: b.assignedAt,
    resolvedAt: b.resolvedAt,
    resolvedBy: b.resolvedBy ? { id: b.resolvedBy, name: names.get(b.resolvedBy) ?? null } : null,
    resolution: b.resolution,
    vendor: b.vendor,
    costPaise: b.costPaise,
    downtimeMinutes: b.downtimeMinutes,
    version: b.version,
  };
}

function toCalibration(c: AssetsCalibration, day: string) {
  const due = isoDay(c.dueOn)!;
  return {
    id: c.id,
    calibratedOn: isoDay(c.calibratedOn)!,
    dueOn: due,
    overdue: due < day,
    agency: c.agency,
    certificateNumber: c.certificateNumber,
    result: c.result,
    notes: c.notes,
    certificate: c.storageKey ? { fileName: c.fileName!, mimeType: c.mimeType!, sizeBytes: c.sizeBytes! } : null,
    createdAt: c.createdAt,
  };
}

async function presentAssets(ctx: AuthedContext, rows: AssetsAsset[], day: string) {
  const departments = await settingsService.departmentNames(ctx, rows.flatMap((r) => (r.departmentId ? [r.departmentId] : [])));
  return rows.map((r) => toAsset(r, day, departments));
}

async function presentBreakdowns(ctx: AuthedContext, rows: (AssetsBreakdown & { asset: AssetRef })[]) {
  const names = await usersService.names(ctx, rows.flatMap((r) => [r.reportedBy, ...(r.resolvedBy ? [r.resolvedBy] : [])]));
  return rows.map((r) => toBreakdown(r, names));
}

async function assetOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findAsset(ctx.user.branchId, id, db);
  if (!row) throw notFound('Asset');
  return row;
}

function assertNotCondemned(asset: AssetsAsset) {
  if (asset.status === 'CONDEMNED') throw businessRule('ASSET_CONDEMNED', `${asset.assetTag} is condemned and cannot be changed.`);
}

async function scheduleOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findSchedule(ctx.user.branchId, id, db);
  if (!row) throw notFound('Maintenance schedule');
  return row;
}

async function breakdownOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findBreakdown(ctx.user.branchId, id, db);
  if (!row) throw notFound('Breakdown ticket');
  return row;
}

async function assertDepartment(ctx: AuthedContext, departmentId: string | null) {
  if (departmentId && !(await settingsService.getDepartment(ctx, departmentId))) throw businessRule('DEPARTMENT_NOT_FOUND', 'Choose a department of this branch.');
}

function assertDates(input: { purchaseDate: string | null; warrantyEndsOn: string | null; amcEndsOn: string | null }, day: string) {
  if (input.purchaseDate && input.purchaseDate > day) throw businessRule('INVALID_DATE', 'The purchase date is in the future.');
  if (input.purchaseDate && input.warrantyEndsOn && input.warrantyEndsOn < input.purchaseDate) throw businessRule('INVALID_DATE', 'The warranty ends before the purchase date.');
}

const assetData = (input: CreateAssetInput) => ({
  name: input.name,
  category: input.category,
  make: input.make,
  model: input.model,
  serialNumber: input.serialNumber,
  departmentId: input.departmentId,
  location: input.location,
  supplier: input.supplier,
  purchaseDate: input.purchaseDate ? dayDate(input.purchaseDate) : null,
  costPaise: input.costPaise,
  salvagePaise: input.salvagePaise,
  usefulLifeYears: input.usefulLifeYears,
  warrantyEndsOn: input.warrantyEndsOn ? dayDate(input.warrantyEndsOn) : null,
  amcEndsOn: input.amcEndsOn ? dayDate(input.amcEndsOn) : null,
});

// Keeps a readable name for downloads, without path parts or characters that break headers.
function safeFileName(name: string, extension: string) {
  const base = name.replace(/\.[^.]*$/, '').replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'certificate';
  return `${base}.${extension}`;
}

export const assetsService = {
  // ---- Assets ----------------------------------------------------------------------------------

  async listAssets(ctx: AuthedContext, query: ListAssetsQuery) {
    const day = await today(ctx);
    const { rows, total } = await repo.listAssets(ctx.user.branchId, query);
    return toPage(await presentAssets(ctx, rows, day), total, query);
  },

  // One asset with its PM schedules and visits, breakdowns and calibrations.
  async getAsset(ctx: AuthedContext, id: string) {
    const day = await today(ctx);
    const asset = await assetOrThrow(ctx, id);
    const [schedules, visits, breakdowns, calibrations] = await Promise.all([
      repo.listSchedulesOfAsset(id),
      repo.listVisitsOfAsset(id),
      repo.listBreakdowns(ctx.user.branchId, { page: 1, pageSize: 20, assetId: id, unresolved: undefined, status: undefined, sort: undefined, search: undefined }),
      repo.listCalibrationsOfAsset(id),
    ]);
    const [presented] = await presentAssets(ctx, [asset], day);
    const names = await usersService.names(ctx, visits.flatMap((v) => (v.createdBy ? [v.createdBy] : [])));
    return {
      ...presented!,
      schedules: schedules.map((s) => toSchedule(s, day)),
      visits: visits.map((v) => toVisit(v, names)),
      breakdowns: await presentBreakdowns(ctx, breakdowns.rows),
      calibrations: calibrations.map((c) => toCalibration(c, day)),
    };
  },

  async createAsset(ctx: AuthedContext, input: CreateAssetInput) {
    const day = await today(ctx);
    assertDates(input, day);
    await assertDepartment(ctx, input.departmentId);
    const row = await prisma.$transaction(async (tx) => {
      const assetTag = await settingsService.nextId(ctx, 'asset_tag', tx);
      const created = await repo.createAsset({ ...scope(ctx), ...stamp(ctx), assetTag, ...assetData(input) }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'asset', entityId: created.id, summary: `Registered asset ${assetTag} ${input.name}` }, tx);
      return created;
    });
    return (await presentAssets(ctx, [row], day))[0]!;
  },

  async updateAsset(ctx: AuthedContext, id: string, input: UpdateAssetInput) {
    const day = await today(ctx);
    assertDates(input, day);
    await assertDepartment(ctx, input.departmentId);
    const row = await prisma.$transaction(async (tx) => {
      const before = await assetOrThrow(ctx, id, tx);
      assertVersion('asset', before, input.version);
      assertNotCondemned(before);
      const after = await repo.updateAsset(id, { ...assetData(input), status: input.status, updatedBy: ctx.user.id }, input.version, tx);
      const fields = ['name', 'category', 'make', 'model', 'serialNumber', 'departmentId', 'location', 'supplier', 'purchaseDate', 'costPaise', 'salvagePaise', 'usefulLifeYears', 'warrantyEndsOn', 'amcEndsOn', 'status'] as const;
      await auditService.record(ctx, { action: 'update', entity: 'asset', entityId: id, summary: `Updated asset ${before.assetTag}`, changes: diffChanges(before, after, fields) }, tx);
      return after;
    });
    return (await presentAssets(ctx, [row], day))[0]!;
  },

  // Takes an asset out of service for good. It stays on the register with the reason.
  async condemnAsset(ctx: AuthedContext, id: string, expectedVersion: number, reason: string) {
    const day = await today(ctx);
    const row = await prisma.$transaction(async (tx) => {
      const before = await assetOrThrow(ctx, id, tx);
      assertVersion('asset', before, expectedVersion);
      assertNotCondemned(before);
      const after = await repo.updateAsset(id, { status: 'CONDEMNED', condemnedAt: new Date(), condemnedBy: ctx.user.id, condemnReason: reason, updatedBy: ctx.user.id }, expectedVersion, tx);
      await auditService.record(ctx, { action: 'update', entity: 'asset', entityId: id, summary: `Condemned asset ${before.assetTag}: ${reason}` }, tx);
      return after;
    });
    return (await presentAssets(ctx, [row], day))[0]!;
  },

  // ---- Preventive maintenance ------------------------------------------------------------------

  async listDue(ctx: AuthedContext, query: DueQuery) {
    const day = await today(ctx);
    const { rows, total } = await repo.listDue(ctx.user.branchId, addDays(dayDate(day), query.withinDays), query);
    return toPage(rows.map((s) => toSchedule(s, day)), total, query);
  },

  async createSchedule(ctx: AuthedContext, assetId: string, input: CreateScheduleInput) {
    const day = await today(ctx);
    const row = await prisma.$transaction(async (tx) => {
      const asset = await assetOrThrow(ctx, assetId, tx);
      assertNotCondemned(asset);
      const created = await repo.createSchedule(
        { ...scope(ctx), ...stamp(ctx), assetId, title: input.title, frequencyDays: input.frequencyDays, nextDueOn: dayDate(input.nextDueOn), checklist: input.checklist },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'asset_pm_schedule', entityId: created.id, summary: `Added PM "${input.title}" every ${input.frequencyDays} days to ${asset.assetTag}` }, tx);
      return repo.findSchedule(ctx.user.branchId, created.id, tx);
    });
    return toSchedule(row!, day);
  },

  async updateSchedule(ctx: AuthedContext, id: string, input: UpdateScheduleInput) {
    const day = await today(ctx);
    const row = await prisma.$transaction(async (tx) => {
      const before = await scheduleOrThrow(ctx, id, tx);
      assertVersion('maintenance schedule', before, input.version);
      const after = await repo.updateSchedule(
        id,
        { title: input.title, frequencyDays: input.frequencyDays, nextDueOn: dayDate(input.nextDueOn), checklist: input.checklist, isActive: input.isActive, updatedBy: ctx.user.id },
        input.version,
        tx,
      );
      const changes = diffChanges(before, after, ['title', 'frequencyDays', 'nextDueOn', 'isActive'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'asset_pm_schedule', entityId: id, summary: `Updated PM "${before.title}" of ${before.asset.assetTag}`, changes }, tx);
      return after;
    });
    return toSchedule(row, day);
  },

  // Records a PM visit and moves the schedule's next due date one frequency after it.
  async recordVisit(ctx: AuthedContext, scheduleId: string, input: RecordVisitInput) {
    const day = await today(ctx);
    if (input.doneOn > day) throw businessRule('INVALID_DATE', 'The visit date is in the future.');
    const row = await prisma.$transaction(async (tx) => {
      const schedule = await scheduleOrThrow(ctx, scheduleId, tx);
      assertVersion('maintenance schedule', schedule, input.version);
      if (!schedule.isActive) throw businessRule('SCHEDULE_INACTIVE', 'This maintenance schedule is switched off.');
      if (schedule.asset.status === 'CONDEMNED') throw businessRule('ASSET_CONDEMNED', `${schedule.asset.assetTag} is condemned.`);
      await repo.createVisit(
        { ...scope(ctx), ...stamp(ctx), scheduleId, assetId: schedule.assetId, doneOn: dayDate(input.doneOn), results: input.results, vendor: input.vendor, costPaise: input.costPaise, notes: input.notes },
        tx,
      );
      const nextDueOn = nextDueAfter(input.doneOn, schedule.frequencyDays);
      const after = await repo.updateSchedule(scheduleId, { lastDoneOn: dayDate(input.doneOn), nextDueOn: dayDate(nextDueOn), updatedBy: ctx.user.id }, input.version, tx);
      const failed = input.results.filter((r) => !r.ok).length;
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'asset_pm_visit',
          entityId: scheduleId,
          summary: `PM "${schedule.title}" done on ${schedule.asset.assetTag} (${input.doneOn})${failed ? `, ${failed} check(s) failed` : ''}; next due ${nextDueOn}`,
        },
        tx,
      );
      return after;
    });
    return toSchedule(row, day);
  },

  // ---- Breakdowns ------------------------------------------------------------------------------

  async listBreakdowns(ctx: AuthedContext, query: ListBreakdownsQuery) {
    const { rows, total } = await repo.listBreakdowns(ctx.user.branchId, query);
    return toPage(await presentBreakdowns(ctx, rows), total, query);
  },

  // Any staff member can report a fault. A working asset is marked out of order.
  async reportBreakdown(ctx: AuthedContext, input: ReportBreakdownInput) {
    const row = await prisma.$transaction(async (tx) => {
      const asset = await assetOrThrow(ctx, input.assetId, tx);
      assertNotCondemned(asset);
      const created = await repo.createBreakdown({ ...scope(ctx), ...stamp(ctx), assetId: asset.id, description: input.description, reportedAt: new Date(), reportedBy: ctx.user.id }, tx);
      if (asset.status === 'IN_USE') await repo.updateAsset(asset.id, { status: 'OUT_OF_ORDER', updatedBy: ctx.user.id }, undefined, tx);
      await auditService.record(ctx, { action: 'create', entity: 'asset_breakdown', entityId: created.id, summary: `Breakdown reported on ${asset.assetTag}: ${input.description}` }, tx);
      return created;
    });
    return (await presentBreakdowns(ctx, [row]))[0]!;
  },

  async assignBreakdown(ctx: AuthedContext, id: string, expectedVersion: number, assignedTo: string) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await breakdownOrThrow(ctx, id, tx);
      assertVersion('breakdown ticket', before, expectedVersion);
      if (before.status === 'RESOLVED') throw businessRule('ALREADY_RESOLVED', 'This breakdown is already resolved.');
      const after = await repo.updateBreakdown(id, { status: 'ASSIGNED', assignedTo, assignedAt: new Date(), updatedBy: ctx.user.id }, expectedVersion, tx);
      if (before.asset.status !== 'CONDEMNED') await repo.updateAsset(before.assetId, { status: 'UNDER_MAINTENANCE', updatedBy: ctx.user.id }, undefined, tx);
      await auditService.record(ctx, { action: 'update', entity: 'asset_breakdown', entityId: id, summary: `Breakdown on ${before.asset.assetTag} assigned to ${assignedTo}` }, tx);
      return after;
    });
    return (await presentBreakdowns(ctx, [row]))[0]!;
  },

  // Closes the ticket with the downtime from report to now. The asset goes back in use when no
  // other ticket on it is still open.
  async resolveBreakdown(ctx: AuthedContext, id: string, input: ResolveBreakdownInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await breakdownOrThrow(ctx, id, tx);
      assertVersion('breakdown ticket', before, input.version);
      if (before.status === 'RESOLVED') throw businessRule('ALREADY_RESOLVED', 'This breakdown is already resolved.');
      const now = new Date();
      const minutes = downtimeMinutes(before.reportedAt, now);
      const after = await repo.updateBreakdown(
        id,
        { status: 'RESOLVED', resolvedAt: now, resolvedBy: ctx.user.id, resolution: input.resolution, vendor: input.vendor, costPaise: input.costPaise, downtimeMinutes: minutes, updatedBy: ctx.user.id },
        input.version,
        tx,
      );
      if (before.asset.status !== 'CONDEMNED' && (await repo.countUnresolved(before.assetId, tx)) === 0) {
        await repo.updateAsset(before.assetId, { status: 'IN_USE', updatedBy: ctx.user.id }, undefined, tx);
      }
      await auditService.record(ctx, { action: 'update', entity: 'asset_breakdown', entityId: id, summary: `Breakdown on ${before.asset.assetTag} resolved after ${minutes} minutes` }, tx);
      return after;
    });
    return (await presentBreakdowns(ctx, [row]))[0]!;
  },

  // ---- Calibration -----------------------------------------------------------------------------

  async recordCalibration(ctx: AuthedContext, assetId: string, input: RecordCalibrationInput, file: UploadedFile | undefined) {
    const day = await today(ctx);
    if (input.calibratedOn > day) throw businessRule('INVALID_DATE', 'The calibration date is in the future.');
    if (input.dueOn <= input.calibratedOn) throw businessRule('INVALID_DATE', 'The next calibration must be due after this one.');
    const asset = await assetOrThrow(ctx, assetId);
    assertNotCondemned(asset);
    if (asset.category !== 'MEDICAL_EQUIPMENT') throw businessRule('NOT_MEDICAL_EQUIPMENT', 'Calibration is recorded for medical equipment only.');
    let stored: { storageKey: string; fileName: string; mimeType: string; sizeBytes: number } | null = null;
    if (file && file.size > 0) {
      const type = detectFileType(file.buffer);
      if (!type) throw businessRule('UNSUPPORTED_FILE_TYPE', 'Upload a PDF, JPEG or PNG file.');
      // The file is written first; a failed save then leaves only an unreferenced file behind.
      const storageKey = `assets/${assetId}/calibration/${randomUUID()}.${type.extension}`;
      await fileStorage.put(storageKey, file.buffer, type.mimeType);
      stored = { storageKey, fileName: safeFileName(file.originalname, type.extension), mimeType: type.mimeType, sizeBytes: file.size };
    }
    const row = await prisma.$transaction(async (tx) => {
      const created = await repo.createCalibration(
        {
          ...scope(ctx),
          ...stamp(ctx),
          assetId,
          calibratedOn: dayDate(input.calibratedOn),
          dueOn: dayDate(input.dueOn),
          agency: input.agency,
          certificateNumber: input.certificateNumber,
          result: input.result,
          notes: input.notes,
          ...(stored ?? {}),
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'asset_calibration', entityId: created.id, summary: `Calibration of ${asset.assetTag} on ${input.calibratedOn}: ${input.result}, next due ${input.dueOn}` }, tx);
      return created;
    });
    return toCalibration(row, day);
  },

  async openCertificate(ctx: AuthedContext, assetId: string, calibrationId: string) {
    await assetOrThrow(ctx, assetId);
    const row = await repo.findCalibration(assetId, calibrationId);
    if (!row) throw notFound('Calibration');
    if (!row.storageKey) throw notFound('Certificate');
    const stream = await fileStorage.read(row.storageKey);
    if (!stream) throw businessRule('FILE_MISSING', 'The certificate file cannot be found. Ask IT to restore it from backup.');
    return { stream, mimeType: row.mimeType!, fileName: row.fileName!, sizeBytes: row.sizeBytes! };
  },
};
