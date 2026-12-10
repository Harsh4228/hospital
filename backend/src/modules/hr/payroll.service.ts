import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { HrPayrollRun, HrPayslip, HrSalaryStructure } from '../../database/generated/client.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import { dayDate, daysInMonth, isoDay, lines, monthRange, scope, stamp, staffNameOrThrow, timezone } from './hr.shared.ts';
import { hrRepository as repo } from './hr.repository.ts';
import { daysWithin } from './leave.service.ts';
import type { ListRunsQuery, LineItem, SalaryStructureInput } from './hr.schemas.ts';

export interface PayslipFigures {
  payableDays: number;
  earnings: LineItem[];
  deductions: LineItem[];
  grossMinor: number;
  totalDeductionsMinor: number;
  netMinor: number;
}

// Earnings are prorated by payable days (days in the month less absences and unpaid leave). PF is
// on the earned basic, ESI on the earned gross; fixed deductions are taken in full. Paise, rounded.
export function computePayslip(
  structure: Pick<HrSalaryStructure, 'basicMinor' | 'pfRateBp' | 'esiRateBp'> & { allowances: LineItem[]; deductions: LineItem[] },
  monthDays: number,
  absentDays: number,
  unpaidLeaveDays: number,
): PayslipFigures {
  const payableDays = Math.max(0, monthDays - absentDays - unpaidLeaveDays);
  // Tenths of a day keep half days exact in integer maths.
  const prorate = (amount: number) => Math.round((amount * Math.round(payableDays * 10)) / (monthDays * 10));
  const earnings = [{ name: 'Basic', amountMinor: prorate(structure.basicMinor) }, ...structure.allowances.map((a) => ({ name: a.name, amountMinor: prorate(a.amountMinor) }))];
  const grossMinor = earnings.reduce((s, e) => s + e.amountMinor, 0);
  const deductions: LineItem[] = [];
  if (structure.pfRateBp > 0) deductions.push({ name: 'Provident fund', amountMinor: Math.round((earnings[0]!.amountMinor * structure.pfRateBp) / 10_000) });
  if (structure.esiRateBp > 0) deductions.push({ name: 'ESI', amountMinor: Math.round((grossMinor * structure.esiRateBp) / 10_000) });
  deductions.push(...structure.deductions);
  const totalDeductionsMinor = deductions.reduce((s, d) => s + d.amountMinor, 0);
  return { payableDays, earnings, deductions, grossMinor, totalDeductionsMinor, netMinor: Math.max(0, grossMinor - totalDeductionsMinor) };
}

const toStructure = (s: HrSalaryStructure, staffName: string | null) => ({
  id: s.id,
  staff: { id: s.staffId, name: staffName },
  basicMinor: s.basicMinor,
  allowances: lines(s.allowances),
  deductions: lines(s.deductions),
  pfRateBp: s.pfRateBp,
  esiRateBp: s.esiRateBp,
  version: s.version,
});

const toPayslip = (p: HrPayslip) => ({
  id: p.id,
  runId: p.runId,
  staffId: p.staffId,
  staffName: p.staffName,
  daysInMonth: p.daysInMonth,
  absentDays: Number(p.absentDays),
  unpaidLeaveDays: Number(p.unpaidLeaveDays),
  payableDays: Number(p.payableDays),
  earnings: lines(p.earnings),
  deductions: lines(p.deductions),
  grossMinor: p.grossMinor,
  totalDeductionsMinor: p.totalDeductionsMinor,
  netMinor: p.netMinor,
});

const toRun = (r: HrPayrollRun) => ({
  id: r.id,
  runNumber: r.runNumber,
  year: r.year,
  month: r.month,
  status: r.status,
  grossMinor: r.grossMinor,
  netMinor: r.netMinor,
  finalisedAt: r.finalisedAt,
  version: r.version,
});

// Payslips for every staff member with a salary structure, from the month's attendance and leave.
async function buildPayslips(ctx: AuthedContext, run: HrPayrollRun, db: Db) {
  const structures = await repo.allStructures(ctx.user.branchId, db);
  const staffIds = structures.map((s) => s.staffId);
  const { from, to } = monthRange(run.year, run.month);
  const today = todayIn(await timezone(ctx));
  const [attendance, roster, leave, names] = await Promise.all([
    repo.attendanceBetween(ctx.user.branchId, staffIds, dayDate(from), dayDate(to), db),
    repo.rosterDaysBetween(ctx.user.branchId, staffIds, dayDate(from), dayDate(to), db),
    repo.activeLeaveBetween(ctx.user.branchId, staffIds, dayDate(from), dayDate(to), db),
    staffService.names(ctx, staffIds),
  ]);
  const monthDays = daysInMonth(run.year, run.month);
  return structures.map((s) => {
    const approved = leave.filter((l) => l.staffId === s.staffId && l.status === 'APPROVED');
    const unpaidLeaveDays = approved.filter((l) => !l.leaveType.isPaid).reduce((sum, l) => sum + daysWithin(l, from, to), 0);
    const present = new Set(attendance.filter((a) => a.staffId === s.staffId).map((a) => isoDay(a.workDate)));
    const rostered = new Set(roster.filter((r) => r.staffId === s.staffId).map((r) => isoDay(r.dutyDate)));
    let absentDays = 0;
    for (const d of rostered) {
      if (d >= today || present.has(d)) continue;
      if (approved.some((l) => isoDay(l.fromDate) <= d && isoDay(l.toDate) >= d)) continue;
      absentDays++;
    }
    const figures = computePayslip({ ...s, allowances: lines(s.allowances), deductions: lines(s.deductions) }, monthDays, absentDays, unpaidLeaveDays);
    return {
      ...scope(ctx),
      ...stamp(ctx),
      runId: run.id,
      staffId: s.staffId,
      staffName: names.get(s.staffId) ?? 'Unknown staff member',
      daysInMonth: monthDays,
      absentDays,
      unpaidLeaveDays,
      payableDays: figures.payableDays,
      earnings: figures.earnings,
      deductions: figures.deductions,
      grossMinor: figures.grossMinor,
      totalDeductionsMinor: figures.totalDeductionsMinor,
      netMinor: figures.netMinor,
    };
  });
}

async function runOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const run = await repo.findRun(ctx.user.branchId, id, db);
  if (!run) throw notFound('Payroll run');
  return run;
}

export const payrollService = {
  // ---- Salary structures -----------------------------------------------------------------------

  async listStructures(ctx: AuthedContext, query: { page: number; pageSize: number }) {
    const { rows, total } = await repo.listStructures(ctx.user.branchId, query);
    const names = await staffService.names(ctx, rows.map((r) => r.staffId));
    return toPage(rows.map((r) => toStructure(r, names.get(r.staffId) ?? null)), total, query);
  },

  async getStructure(ctx: AuthedContext, staffId: string) {
    const name = await staffNameOrThrow(ctx, staffId);
    const row = await repo.findStructure(ctx.user.branchId, staffId);
    if (!row) throw notFound('Salary structure');
    return toStructure(row, name);
  },

  // Amounts are not written to the audit log; only that the structure changed.
  async saveStructure(ctx: AuthedContext, staffId: string, input: SalaryStructureInput) {
    const name = await staffNameOrThrow(ctx, staffId);
    return prisma.$transaction(async (tx) => {
      const before = await repo.findStructure(ctx.user.branchId, staffId, tx);
      const data = { basicMinor: input.basicMinor, allowances: input.allowances, deductions: input.deductions, pfRateBp: input.pfRateBp, esiRateBp: input.esiRateBp, updatedBy: ctx.user.id };
      let row: HrSalaryStructure;
      if (before) {
        if (input.version === undefined) throw businessRule('VERSION_REQUIRED', 'Reload the page and try again.');
        assertVersion('salary structure', before, input.version);
        row = await repo.updateStructure(before.id, data, input.version, tx);
      } else {
        row = await repo.createStructure({ ...scope(ctx), ...data, createdBy: ctx.user.id, staffId }, tx);
      }
      await auditService.record(ctx, { action: before ? 'update' : 'create', entity: 'hr_salary_structure', entityId: row.id, summary: `${before ? 'Changed' : 'Set'} the salary structure of ${name}` }, tx);
      return toStructure(row, name);
    });
  },

  // ---- Payroll runs ----------------------------------------------------------------------------

  async listRuns(ctx: AuthedContext, query: ListRunsQuery) {
    const { rows, total } = await repo.listRuns(ctx.user.branchId, query);
    return toPage(rows.map(toRun), total, query);
  },

  async getRun(ctx: AuthedContext, id: string) {
    const run = await runOrThrow(ctx, id);
    await auditService.record(ctx, { action: 'read', entity: 'hr_payroll_run', entityId: id, summary: `Viewed payroll ${run.runNumber}` });
    return { ...toRun(run), payslips: run.payslips.map(toPayslip) };
  },

  async createRun(ctx: AuthedContext, input: { year: number; month: number }) {
    const id = await prisma.$transaction(async (tx) => {
      if (await repo.findRunByPeriod(ctx.user.branchId, input.year, input.month, tx)) {
        throw businessRule('RUN_EXISTS', `Payroll for ${input.year}-${String(input.month).padStart(2, '0')} already exists. Open it and recompute.`);
      }
      const runNumber = await settingsService.nextId(ctx, 'hr_payroll_run', tx);
      const run = await repo.createRun({ ...scope(ctx), ...stamp(ctx), runNumber, year: input.year, month: input.month }, tx);
      const payslips = await buildPayslips(ctx, run, tx);
      await repo.replacePayslips(run.id, payslips, tx);
      await repo.updateRun(run.id, { grossMinor: payslips.reduce((s, p) => s + p.grossMinor, 0), netMinor: payslips.reduce((s, p) => s + p.netMinor, 0) }, undefined, tx);
      await auditService.record(ctx, { action: 'create', entity: 'hr_payroll_run', entityId: run.id, summary: `Ran payroll ${runNumber} for ${input.year}-${String(input.month).padStart(2, '0')} (${payslips.length} payslips)` }, tx);
      return run.id;
    });
    return this.getRun(ctx, id);
  },

  // Recomputes a draft from the latest attendance, leave and salary structures.
  async recomputeRun(ctx: AuthedContext, id: string, version: number) {
    await prisma.$transaction(async (tx) => {
      const run = await runOrThrow(ctx, id, tx);
      assertVersion('payroll run', run, version);
      if (run.status !== 'DRAFT') throw businessRule('RUN_LOCKED', 'This payroll is finalised and cannot change.');
      const payslips = await buildPayslips(ctx, run, tx);
      await repo.replacePayslips(run.id, payslips, tx);
      await repo.updateRun(run.id, { grossMinor: payslips.reduce((s, p) => s + p.grossMinor, 0), netMinor: payslips.reduce((s, p) => s + p.netMinor, 0), updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'hr_payroll_run', entityId: id, summary: `Recomputed payroll ${run.runNumber}` }, tx);
    });
    return this.getRun(ctx, id);
  },

  async finaliseRun(ctx: AuthedContext, id: string, version: number) {
    await prisma.$transaction(async (tx) => {
      const run = await runOrThrow(ctx, id, tx);
      assertVersion('payroll run', run, version);
      if (run.status !== 'DRAFT') throw businessRule('RUN_LOCKED', 'This payroll is already finalised.');
      if (run.payslips.length === 0) throw businessRule('RUN_EMPTY', 'There are no payslips. Set salary structures, then recompute.');
      await repo.updateRun(id, { status: 'FINALISED', finalisedAt: new Date(), finalisedBy: ctx.user.id, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'hr_payroll_run', entityId: id, summary: `Finalised payroll ${run.runNumber}` }, tx);
    });
    return this.getRun(ctx, id);
  },

  async getPayslip(ctx: AuthedContext, id: string) {
    const row = await repo.findPayslip(ctx.user.branchId, id);
    if (!row) throw notFound('Payslip');
    await auditService.record(ctx, { action: 'read', entity: 'hr_payslip', entityId: id, summary: `Viewed the payslip of ${row.staffName} (${row.run.runNumber})` });
    return { ...toPayslip(row), run: toRun(row.run) };
  },
};
