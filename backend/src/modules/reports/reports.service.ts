// Reports: read-only aggregates over other modules' data. Reports owns no tables; every number
// comes from a read method exported by the owning module (billing, opd, ipd, beds, pharmacy).
// Days are the hospital's local days. Only pending dues names patients, and each one shown is
// written to the audit log.
import { auditService } from '../../audit/index.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn, todayIn } from '../../common/time-zone.ts';
import { bedsService } from '../beds/index.ts';
import { billingService } from '../billing/index.ts';
import { ipdService } from '../ipd/index.ts';
import { opdService } from '../opd/index.ts';
import { pharmacyService } from '../pharmacy/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import type { DailySummaryQuery, PendingDuesExportQuery, PendingDuesQuery, RangeQuery } from './reports.schemas.ts';

const NO_DEPARTMENT = 'No department';
const NO_DOCTOR = 'No doctor';
export const DUES_EXPORT_LIMIT = 5000;
const DAY_MS = 86_400_000;

async function timezoneOf(ctx: AuthedContext) {
  return (await settingsService.getHospitalSummary(ctx.user.hospitalId)).timezone;
}

// [start of `from`, end of `to`) in the hospital's time zone.
function rangeIn(timezone: string, from: string, to: string) {
  return { start: dayRangeIn(timezone, from).start, end: dayRangeIn(timezone, to).end };
}

// Occupied of total as a percentage with one decimal.
export function percent(part: number, total: number) {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}

type Group = { id: string | null; totalMinor: number; bills: Set<string> };

function addTo(groups: Map<string, Group>, id: string | null, billId: string, totalMinor: number) {
  const key = id ?? '';
  const group = groups.get(key) ?? { id, totalMinor: 0, bills: new Set<string>() };
  group.totalMinor += totalMinor;
  group.bills.add(billId);
  groups.set(key, group);
}

const byTotal = <T extends { totalMinor: number; name: string }>(a: T, b: T) => b.totalMinor - a.totalMinor || a.name.localeCompare(b.name);

function bedCounts(rows: { status: string; count: number }[]) {
  const count = (status: string) => rows.filter((r) => r.status === status).reduce((sum, r) => sum + r.count, 0);
  const totalBeds = rows.reduce((sum, r) => sum + r.count, 0);
  const occupiedBeds = count('OCCUPIED');
  return {
    totalBeds,
    occupiedBeds,
    freeBeds: count('FREE'),
    reservedBeds: count('RESERVED'),
    cleaningBeds: count('CLEANING'),
    occupancyPercent: percent(occupiedBeds, totalBeds),
  };
}

async function auditDues(ctx: AuthedContext, rows: { patient: { id: string; fullName: string; mrn: string } }[], how: string) {
  const patients = new Map(rows.map((r) => [r.patient.id, r.patient]));
  for (const p of patients.values()) {
    await auditService.record(ctx, {
      action: 'read',
      entity: 'report',
      entityId: 'pending-dues',
      patientId: p.id,
      summary: `${how} pending dues of ${p.fullName} (${p.mrn})`,
    });
  }
}

export const reportsService = {
  // OPD visits, admissions, discharges and money collected on one day.
  async dailySummary(ctx: AuthedContext, query: DailySummaryQuery) {
    const timezone = await timezoneOf(ctx);
    const date = query.date ?? todayIn(timezone);
    const range = dayRangeIn(timezone, date);
    const [opd, ipd, collections] = await Promise.all([
      opdService.visitCounts(ctx, range),
      ipdService.countMovements(ctx, range),
      billingService.collections(ctx, date),
    ]);
    return { date, opdVisits: opd.visits, opdCompleted: opd.completed, admissions: ipd.admissions, discharges: ipd.discharges, collections };
  },

  // Revenue of bills finalised in the range, by department, doctor and service.
  async revenue(ctx: AuthedContext, query: RangeQuery) {
    const timezone = await timezoneOf(ctx);
    const lines = await billingService.revenueLines(ctx, rangeIn(timezone, query.from, query.to));
    const billIds = [...new Set(lines.map((l) => l.billId))];
    const serviceIds = lines.flatMap((l) => (l.serviceId ? [l.serviceId] : []));
    const [opdDoctors, admissionRows, serviceDepartments] = await Promise.all([
      opdService.doctorsForBills(ctx, billIds),
      ipdService.billLinks(ctx, billIds),
      settingsService.serviceDepartments(ctx, serviceIds),
    ]);
    const admissions = new Map(admissionRows.flatMap((a) => (a.billId ? [[a.billId, { doctorId: a.admittingDoctorId, departmentId: a.departmentId }] as const] : [])));
    const doctorOf = (billId: string) => opdDoctors.get(billId) ?? admissions.get(billId)?.doctorId ?? null;
    const doctors = await staffService.namesWithDepartment(ctx, billIds.flatMap((id) => doctorOf(id) ?? []));

    const departments = new Map<string, Group>();
    const doctorGroups = new Map<string, Group>();
    const services = new Map<string, { serviceId: string | null; code: string; name: string; category: string; quantity: number; totalMinor: number }>();
    let totalMinor = 0;
    for (const line of lines) {
      const doctorId = doctorOf(line.billId);
      // The service's own department first; a doctor fee or bed charge has none, so it goes to
      // the admission's department, then the doctor's.
      const departmentId =
        (line.serviceId ? serviceDepartments.get(line.serviceId) : null) ??
        admissions.get(line.billId)?.departmentId ??
        (doctorId ? doctors.get(doctorId)?.departmentId : null) ??
        null;
      addTo(departments, departmentId, line.billId, line.totalMinor);
      addTo(doctorGroups, doctorId, line.billId, line.totalMinor);
      const key = line.serviceId ?? `${line.code}\u0000${line.name}`;
      const service = services.get(key) ?? { serviceId: line.serviceId, code: line.code, name: line.name, category: line.category, quantity: 0, totalMinor: 0 };
      service.quantity += line.quantity;
      service.totalMinor += line.totalMinor;
      services.set(key, service);
      totalMinor += line.totalMinor;
    }

    const departmentNames = await settingsService.departmentNames(ctx, [...departments.values()].flatMap((g) => g.id ?? []));
    const toRow = (g: Group, name: string) => ({ id: g.id, name, billCount: g.bills.size, totalMinor: g.totalMinor });
    return {
      from: query.from,
      to: query.to,
      billCount: billIds.length,
      totalMinor,
      byDepartment: [...departments.values()].map((g) => toRow(g, g.id ? (departmentNames.get(g.id) ?? 'Unknown department') : NO_DEPARTMENT)).sort(byTotal),
      byDoctor: [...doctorGroups.values()].map((g) => toRow(g, g.id ? (doctors.get(g.id)?.name ?? 'Unknown doctor') : NO_DOCTOR)).sort(byTotal),
      byService: [...services.values()].sort(byTotal),
    };
  },

  // Active beds right now, overall and by ward.
  async bedOccupancy(ctx: AuthedContext) {
    const rows = await bedsService.occupancyCounts(ctx);
    const wards = new Map<string, { wardId: string; wardName: string; rows: typeof rows }>();
    for (const row of rows) {
      const ward = wards.get(row.wardId) ?? { wardId: row.wardId, wardName: row.wardName, rows: [] };
      ward.rows.push(row);
      wards.set(row.wardId, ward);
    }
    return {
      at: new Date(),
      ...bedCounts(rows),
      byWard: [...wards.values()].map((w) => ({ wardId: w.wardId, wardName: w.wardName, ...bedCounts(w.rows) })).sort((a, b) => a.wardName.localeCompare(b.wardName)),
    };
  },

  // Pharmacy sales and returns in the range, and the value of stock now.
  async pharmacy(ctx: AuthedContext, query: RangeQuery) {
    const timezone = await timezoneOf(ctx);
    const [sales, stock] = await Promise.all([
      pharmacyService.salesSummary(ctx, rangeIn(timezone, query.from, query.to)),
      pharmacyService.stockValue(ctx, todayIn(timezone)),
    ]);
    return { from: query.from, to: query.to, ...sales, stock };
  },

  // Final bills with money still due, with the patient. Every patient shown is audited.
  async pendingDues(ctx: AuthedContext, query: PendingDuesQuery) {
    const result = await this.dues(ctx, query);
    await auditDues(ctx, result.data, 'Viewed');
    return result;
  },

  // Every pending due (up to DUES_EXPORT_LIMIT, largest first), for the Excel export.
  async pendingDuesForExport(ctx: AuthedContext, query: PendingDuesExportQuery) {
    const result = await this.dues(ctx, { ...query, page: 1, pageSize: DUES_EXPORT_LIMIT, sort: undefined });
    await auditDues(ctx, result.data, 'Exported');
    return result;
  },

  async dues(ctx: AuthedContext, query: PendingDuesQuery) {
    const timezone = query.from || query.to ? await timezoneOf(ctx) : null;
    const finalised = timezone
      ? { start: query.from ? dayRangeIn(timezone, query.from).start : undefined, end: query.to ? dayRangeIn(timezone, query.to).end : undefined }
      : {};
    const { rows, total, dueMinor } = await billingService.pendingDues(ctx, query, finalised);
    const now = Date.now();
    return {
      data: rows.map((r) => ({ ...r, daysOutstanding: Math.max(0, Math.floor((now - r.finalisedAt.getTime()) / DAY_MS)) })),
      meta: { page: query.page, pageSize: query.pageSize, total },
      summary: { billCount: total, dueMinor },
    };
  },
};
