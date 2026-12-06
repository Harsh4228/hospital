// MIS: management dashboards. Read-only aggregates over other modules' data, with no tables of
// its own and no patient-identifiable data in any response (counts, money, department, service
// and doctor names only), so nothing here is audited. Revenue comes from the reports module's
// revenue report so both screens agree. Aggregates that the owning module does not export yet
// (see backend/wave7-snippets/mis.md, "Other modules") are looked up at run time: when absent the
// metric is null and its key is listed in `unavailable`.
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn } from '../../common/time-zone.ts';
import { appointmentsService } from '../appointments/index.ts';
import { billingService } from '../billing/index.ts';
import { emergencyService } from '../emergency/index.ts';
import { ipdService } from '../ipd/index.ts';
import { labService } from '../lab/index.ts';
import { opdService } from '../opd/index.ts';
import { pharmacyService } from '../pharmacy/index.ts';
import { radiologyService } from '../radiology/index.ts';
import { reportsService } from '../reports/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import { daysBetween, type MisRangeQuery } from './mis.schemas.ts';

type Range = { start: Date; end: Date };
type DayCount = { day: string; visits: number };

// What MIS expects from each optional aggregate (signatures in the snippet file).
interface Optional {
  collectionsTotal: (ctx: AuthedContext, range: Range) => Promise<{ receivedMinor: number; refundedMinor: number; netMinor: number }>;
  revenueByDay: (ctx: AuthedContext, range: Range, timezone: string) => Promise<{ day: string; totalMinor: number }[]>;
  visitsByDay: (ctx: AuthedContext, range: Range, timezone: string) => Promise<DayCount[]>;
  doctorStats: (ctx: AuthedContext, range: Range) => Promise<{ doctorId: string; visits: number; completed: number; admissionsAdvised: number }[]>;
  diagnosisCounts: (ctx: AuthedContext, range: Range, limit: number) => Promise<{ diagnosis: string; count: number }[]>;
  lengthOfStay: (ctx: AuthedContext, range: Range) => Promise<{ discharges: number; averageDays: number | null }>;
  dischargeDiagnosisCounts: (ctx: AuthedContext, range: Range, limit: number) => Promise<{ diagnosis: string; count: number }[]>;
  testVolume: (ctx: AuthedContext, range: Range) => Promise<{ orders: number; tests: number }>;
  orderVolume: (ctx: AuthedContext, range: Range) => Promise<{ orders: number; byModality: { modality: string; count: number }[] }>;
  casesByTriage: (ctx: AuthedContext, range: Range) => Promise<{ triageLevel: number; count: number }[]>;
  waitingTimes: (ctx: AuthedContext, range: Range) => Promise<{ doctorId: string; seen: number; averageWaitMinutes: number | null }[]>;
}

// The function `name` on `service`, bound, or null when that module does not export it yet.
export function optional<K extends keyof Optional>(service: object, name: K): Optional[K] | null {
  const fn = (service as Record<string, unknown>)[name];
  return typeof fn === 'function' ? (fn.bind(service) as Optional[K]) : null;
}

const DISEASE_LIMIT = 50;
const DIAGNOSIS_FETCH = 200;

function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// The period of the same length that ends the day before `from`.
export function previousPeriod(from: string, to: string) {
  const length = daysBetween(from, to) + 1;
  const previousTo = addDays(from, -1);
  return { from: addDays(previousTo, -(length - 1)), to: previousTo };
}

function rangeIn(timezone: string, from: string, to: string): Range {
  return { start: dayRangeIn(timezone, from).start, end: dayRangeIn(timezone, to).end };
}

export function daysOf(from: string, to: string) {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

// A leading ICD-10 code in diagnosis text ("E11.9 Type 2 diabetes", "J18.9 - Pneumonia").
const ICD = /^([A-Z][0-9][0-9A-Z](?:\.[0-9A-Z]{1,4})?)(?=[\s:\-–,]|$)[\s:\-–,]*/i;
export function splitIcd(text: string) {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  const match = ICD.exec(trimmed);
  if (!match) return { icdCode: null, diagnosis: trimmed };
  return { icdCode: match[1]!.toUpperCase(), diagnosis: trimmed.slice(match[0].length) || match[1]!.toUpperCase() };
}

async function timezoneOf(ctx: AuthedContext) {
  return (await settingsService.getHospitalSummary(ctx.user.hospitalId)).timezone;
}

// Runs a source when present; records the key as unavailable when not (or when it fails to load).
function tracker() {
  const unavailable = new Set<string>();
  async function get<T>(key: string, run: (() => Promise<T>) | null): Promise<T | null> {
    if (!run) {
      unavailable.add(key);
      return null;
    }
    return run();
  }
  return { unavailable, get };
}

async function periodFigures(ctx: AuthedContext, t: ReturnType<typeof tracker>, timezone: string, from: string, to: string) {
  const range = rangeIn(timezone, from, to);
  const collections = optional(billingService, 'collectionsTotal');
  const los = optional(ipdService, 'lengthOfStay');
  const lab = optional(labService, 'testVolume');
  const imaging = optional(radiologyService, 'orderVolume');
  const er = optional(emergencyService, 'casesByTriage');
  const [opd, ipd, revenue, pharmacy, collected, stay, labVolume, imagingVolume, triage] = await Promise.all([
    opdService.visitCounts(ctx, range),
    ipdService.countMovements(ctx, range),
    reportsService.revenue(ctx, { from, to }),
    pharmacyService.salesSummary(ctx, range, 1),
    t.get('collectedMinor', collections && (() => collections(ctx, range))),
    t.get('alosDays', los && (() => los(ctx, range))),
    t.get('labTests', lab && (() => lab(ctx, range))),
    t.get('imagingStudies', imaging && (() => imaging(ctx, range))),
    t.get('erCases', er && (() => er(ctx, range))),
  ]);
  return { range, opd, ipd, revenue, pharmacy, collected, stay, labVolume, imagingVolume, triage };
}

const metric = (current: number | null | undefined, previous: number | null | undefined) => ({ current: current ?? null, previous: previous ?? null });

export const misService = {
  async dashboard(ctx: AuthedContext, query: MisRangeQuery) {
    const timezone = await timezoneOf(ctx);
    const previous = previousPeriod(query.from, query.to);
    const t = tracker();
    const [now, before, beds] = await Promise.all([
      periodFigures(ctx, t, timezone, query.from, query.to),
      periodFigures(ctx, t, timezone, previous.from, previous.to),
      reportsService.bedOccupancy(ctx),
    ]);

    const revenueByDay = optional(billingService, 'revenueByDay');
    const visitsByDay = optional(opdService, 'visitsByDay');
    const [dayRevenue, dayVisits] = await Promise.all([
      t.get('revenueTrend', revenueByDay && (() => revenueByDay(ctx, now.range, timezone))),
      t.get('footfallTrend', visitsByDay && (() => visitsByDay(ctx, now.range, timezone))),
    ]);
    const revenueMap = new Map((dayRevenue ?? []).map((d) => [d.day, d.totalMinor]));
    const visitMap = new Map((dayVisits ?? []).map((d) => [d.day, d.visits]));
    const trend = daysOf(query.from, query.to).map((day) => ({
      day,
      revenueMinor: dayRevenue ? (revenueMap.get(day) ?? 0) : null,
      opdVisits: dayVisits ? (visitMap.get(day) ?? 0) : null,
    }));

    const byCategory = new Map<string, { category: string; quantity: number; totalMinor: number }>();
    for (const s of now.revenue.byService) {
      const row = byCategory.get(s.category) ?? { category: s.category, quantity: 0, totalMinor: 0 };
      row.quantity += s.quantity;
      row.totalMinor += s.totalMinor;
      byCategory.set(s.category, row);
    }
    const erCount = (rows: { count: number }[] | null) => (rows ? rows.reduce((sum, r) => sum + r.count, 0) : null);

    return {
      from: query.from,
      to: query.to,
      previousFrom: previous.from,
      previousTo: previous.to,
      metrics: {
        opdVisits: metric(now.opd.visits, before.opd.visits),
        admissions: metric(now.ipd.admissions, before.ipd.admissions),
        discharges: metric(now.ipd.discharges, before.ipd.discharges),
        alosDays: metric(now.stay?.averageDays, before.stay?.averageDays),
        revenueMinor: metric(now.revenue.totalMinor, before.revenue.totalMinor),
        collectedMinor: metric(now.collected?.netMinor, before.collected?.netMinor),
        pharmacySalesMinor: metric(now.pharmacy.netMinor, before.pharmacy.netMinor),
        labTests: metric(now.labVolume?.tests, before.labVolume?.tests),
        imagingStudies: metric(now.imagingVolume?.orders, before.imagingVolume?.orders),
        erCases: metric(erCount(now.triage), erCount(before.triage)),
      },
      bedOccupancy: { totalBeds: beds.totalBeds, occupiedBeds: beds.occupiedBeds, occupancyPercent: beds.occupancyPercent },
      revenueByDepartment: now.revenue.byDepartment,
      revenueByServiceType: [...byCategory.values()].sort((a, b) => b.totalMinor - a.totalMinor || a.category.localeCompare(b.category)),
      erByTriage: now.triage
        ? [1, 2, 3, 4, 5].map((level) => ({ key: String(level), count: now.triage!.filter((r) => r.triageLevel === level).reduce((sum, r) => sum + r.count, 0) }))
        : null,
      imagingByModality: now.imagingVolume ? now.imagingVolume.byModality.map((m) => ({ key: m.modality, count: m.count })).sort((a, b) => b.count - a.count) : null,
      trend,
      unavailable: [...t.unavailable].sort(),
    };
  },

  // Per doctor: OPD visits, completed, admissions advised, average wait and revenue.
  async doctorPerformance(ctx: AuthedContext, query: MisRangeQuery) {
    const timezone = await timezoneOf(ctx);
    const range = rangeIn(timezone, query.from, query.to);
    const t = tracker();
    const stats = optional(opdService, 'doctorStats');
    const waits = optional(appointmentsService, 'waitingTimes');
    const [revenue, visitRows, waitRows] = await Promise.all([
      reportsService.revenue(ctx, query),
      t.get('visits', stats && (() => stats(ctx, range))),
      t.get('averageWaitMinutes', waits && (() => waits(ctx, range))),
    ]);
    const revenueOf = new Map(revenue.byDoctor.flatMap((d) => (d.id ? [[d.id, d] as const] : [])));
    const visitsOf = new Map((visitRows ?? []).map((v) => [v.doctorId, v]));
    const waitOf = new Map((waitRows ?? []).map((w) => [w.doctorId, w]));
    const ids = [...new Set([...revenueOf.keys(), ...visitsOf.keys(), ...waitOf.keys()])];
    const names = await staffService.namesWithDepartment(ctx, ids.filter((id) => !revenueOf.has(id)));
    const doctors = ids.map((doctorId) => {
      const v = visitsOf.get(doctorId);
      return {
        doctorId,
        name: revenueOf.get(doctorId)?.name ?? names.get(doctorId)?.name ?? 'Unknown doctor',
        visits: visitRows ? (v?.visits ?? 0) : null,
        completed: visitRows ? (v?.completed ?? 0) : null,
        admissionsAdvised: visitRows ? (v?.admissionsAdvised ?? 0) : null,
        averageWaitMinutes: waitOf.get(doctorId)?.averageWaitMinutes ?? null,
        revenueMinor: revenueOf.get(doctorId)?.totalMinor ?? 0,
      };
    });
    doctors.sort((a, b) => (b.visits ?? 0) - (a.visits ?? 0) || b.revenueMinor - a.revenueMinor || a.name.localeCompare(b.name));
    return { from: query.from, to: query.to, doctors, unavailable: [...t.unavailable].sort() };
  },

  // Most frequent diagnoses: OPD visit diagnoses and IPD discharge final diagnoses.
  async diseaseStats(ctx: AuthedContext, query: MisRangeQuery) {
    const timezone = await timezoneOf(ctx);
    const range = rangeIn(timezone, query.from, query.to);
    const t = tracker();
    const opd = optional(opdService, 'diagnosisCounts');
    const ipd = optional(ipdService, 'dischargeDiagnosisCounts');
    const [opdRows, ipdRows] = await Promise.all([
      t.get('opdDiagnoses', opd && (() => opd(ctx, range, DIAGNOSIS_FETCH))),
      t.get('ipdDiagnoses', ipd && (() => ipd(ctx, range, DIAGNOSIS_FETCH))),
    ]);
    const groups = new Map<string, { diagnosis: string; icdCode: string | null; opdCount: number; ipdCount: number; total: number }>();
    const add = (rows: { diagnosis: string; count: number }[] | null, field: 'opdCount' | 'ipdCount') => {
      for (const row of rows ?? []) {
        const { icdCode, diagnosis } = splitIcd(row.diagnosis);
        if (!diagnosis) continue;
        const key = icdCode ?? diagnosis.toLowerCase();
        const group = groups.get(key) ?? { diagnosis, icdCode, opdCount: 0, ipdCount: 0, total: 0 };
        group[field] += row.count;
        group.total += row.count;
        groups.set(key, group);
      }
    };
    add(opdRows, 'opdCount');
    add(ipdRows, 'ipdCount');
    const diseases = [...groups.values()].sort((a, b) => b.total - a.total || a.diagnosis.localeCompare(b.diagnosis)).slice(0, DISEASE_LIMIT);
    return { from: query.from, to: query.to, diseases, unavailable: [...t.unavailable].sort() };
  },
};
