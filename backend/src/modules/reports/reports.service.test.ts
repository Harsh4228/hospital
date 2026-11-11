import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })),
    serviceDepartments: vi.fn(async () => new Map()),
    departmentNames: vi.fn(async () => new Map()),
  },
}));
vi.mock('../opd/index.ts', () => ({ opdService: { visitCounts: vi.fn(), doctorsForBills: vi.fn(async () => new Map()) } }));
vi.mock('../ipd/index.ts', () => ({ ipdService: { countMovements: vi.fn(), billLinks: vi.fn(async () => []) } }));
vi.mock('../billing/index.ts', () => ({ billingService: { collections: vi.fn(), revenueLines: vi.fn(), pendingDues: vi.fn() } }));
vi.mock('../beds/index.ts', () => ({ bedsService: { occupancyCounts: vi.fn() } }));
vi.mock('../pharmacy/index.ts', () => ({ pharmacyService: { salesSummary: vi.fn(), stockValue: vi.fn() } }));
vi.mock('../staff/index.ts', () => ({ staffService: { namesWithDepartment: vi.fn(async () => new Map()) } }));

const { auditService } = await import('../../audit/index.ts');
const { settingsService } = await import('../settings/index.ts');
const { opdService } = await import('../opd/index.ts');
const { ipdService } = await import('../ipd/index.ts');
const { billingService } = await import('../billing/index.ts');
const { bedsService } = await import('../beds/index.ts');
const { pharmacyService } = await import('../pharmacy/index.ts');
const { staffService } = await import('../staff/index.ts');
const { reportsService, percent } = await import('./reports.service.ts');
const { rangeQuery } = await import('./reports.schemas.ts');

const ctx = makeCtx(['reports.read', 'reports.revenue', 'reports.dues']);
const mocked = <T>(fn: T) => vi.mocked(fn as never) as unknown as ReturnType<typeof vi.fn>;

const DEPT_LAB = '00000000-0000-7000-8000-00000000d001';
const DEPT_MED = '00000000-0000-7000-8000-00000000d002';
const DEPT_SURG = '00000000-0000-7000-8000-00000000d003';
const DR_A = '00000000-0000-7000-8000-00000000a001';
const DR_B = '00000000-0000-7000-8000-00000000a002';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('daily summary', () => {
  it('counts the hospital-local day and takes collections from billing', async () => {
    mocked(opdService.visitCounts).mockResolvedValueOnce({ visits: 12, completed: 10 });
    mocked(ipdService.countMovements).mockResolvedValueOnce({ admissions: 3, discharges: 2 });
    const collections = { date: '2026-11-10', byMode: [], receivedMinor: 150000, refundedMinor: 5000, netMinor: 145000 };
    mocked(billingService.collections).mockResolvedValueOnce(collections);

    const res = await reportsService.dailySummary(ctx, { date: '2026-11-10' });

    // Midnight in India is 18:30 UTC the day before.
    const range = { start: new Date('2026-11-09T18:30:00.000Z'), end: new Date('2026-11-10T18:30:00.000Z') };
    expect(opdService.visitCounts).toHaveBeenCalledWith(ctx, range);
    expect(ipdService.countMovements).toHaveBeenCalledWith(ctx, range);
    expect(billingService.collections).toHaveBeenCalledWith(ctx, '2026-11-10');
    expect(res).toEqual({ date: '2026-11-10', opdVisits: 12, opdCompleted: 10, admissions: 3, discharges: 2, collections });
  });

  it("defaults to today in the hospital's time zone", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-10T20:00:00Z')); // already 11 Nov in India
    mocked(opdService.visitCounts).mockResolvedValueOnce({ visits: 0, completed: 0 });
    mocked(ipdService.countMovements).mockResolvedValueOnce({ admissions: 0, discharges: 0 });
    mocked(billingService.collections).mockResolvedValueOnce({ date: '2026-11-11', byMode: [], receivedMinor: 0, refundedMinor: 0, netMinor: 0 });
    const res = await reportsService.dailySummary(ctx, {});
    vi.useRealTimers();
    expect(res.date).toBe('2026-11-11');
  });
});

describe('revenue', () => {
  const lines = [
    // OPD bill b1 by Dr A (Medicine): doctor fee with no service, and a lab test.
    { billId: 'b1', serviceId: null, code: 'CONSULT', name: 'Consultation: Dr A', category: 'CONSULTATION', quantity: 1, totalMinor: 50000 },
    { billId: 'b1', serviceId: 's-cbc', code: 'CBC', name: 'Blood count', category: 'LAB_TEST', quantity: 1, totalMinor: 30000 },
    // IPD bill b2 by Dr B, admitted under Surgery: bed charge and a lab test.
    { billId: 'b2', serviceId: null, code: 'BED', name: 'Bed charges', category: 'ROOM', quantity: 3, totalMinor: 300000 },
    { billId: 'b2', serviceId: 's-cbc', code: 'CBC', name: 'Blood count', category: 'LAB_TEST', quantity: 2, totalMinor: 60000 },
    // Counter bill b3: no visit or admission, service without a department.
    { billId: 'b3', serviceId: 's-xray', code: 'XR', name: 'X-ray', category: 'IMAGING', quantity: 1, totalMinor: 40000 },
  ];

  beforeEach(() => {
    mocked(billingService.revenueLines).mockResolvedValueOnce(lines);
    mocked(opdService.doctorsForBills).mockResolvedValueOnce(new Map([['b1', DR_A]]));
    mocked(ipdService.billLinks).mockResolvedValueOnce([{ billId: 'b2', admittingDoctorId: DR_B, departmentId: DEPT_SURG }]);
    mocked(settingsService.serviceDepartments).mockResolvedValueOnce(new Map([['s-cbc', DEPT_LAB], ['s-xray', null]]));
    mocked(staffService.namesWithDepartment).mockResolvedValueOnce(
      new Map([
        [DR_A, { name: 'Dr A', departmentId: DEPT_MED }],
        [DR_B, { name: 'Dr B', departmentId: DEPT_MED }],
      ]),
    );
    mocked(settingsService.departmentNames).mockResolvedValueOnce(new Map([[DEPT_LAB, 'Laboratory'], [DEPT_MED, 'Medicine'], [DEPT_SURG, 'Surgery']]));
  });

  it('reads final bills in the hospital-local range', async () => {
    await reportsService.revenue(ctx, { from: '2026-11-01', to: '2026-11-09' });
    expect(billingService.revenueLines).toHaveBeenCalledWith(ctx, { start: new Date('2026-10-31T18:30:00.000Z'), end: new Date('2026-11-09T18:30:00.000Z') });
  });

  it('totals every line once, with the number of bills', async () => {
    const res = await reportsService.revenue(ctx, { from: '2026-11-01', to: '2026-11-09' });
    expect(res.totalMinor).toBe(480000);
    expect(res.billCount).toBe(3);
    const sum = (rows: { totalMinor: number }[]) => rows.reduce((s, r) => s + r.totalMinor, 0);
    expect(sum(res.byDepartment)).toBe(480000);
    expect(sum(res.byDoctor)).toBe(480000);
    expect(sum(res.byService)).toBe(480000);
  });

  it("puts a line under its service's department, else the admission's, else the doctor's", async () => {
    const res = await reportsService.revenue(ctx, { from: '2026-11-01', to: '2026-11-09' });
    expect(res.byDepartment).toEqual([
      { id: DEPT_SURG, name: 'Surgery', billCount: 1, totalMinor: 300000 },
      { id: DEPT_LAB, name: 'Laboratory', billCount: 2, totalMinor: 90000 },
      { id: DEPT_MED, name: 'Medicine', billCount: 1, totalMinor: 50000 },
      { id: null, name: 'No department', billCount: 1, totalMinor: 40000 },
    ]);
  });

  it('puts a bill under the OPD doctor or the admitting doctor', async () => {
    const res = await reportsService.revenue(ctx, { from: '2026-11-01', to: '2026-11-09' });
    expect(res.byDoctor).toEqual([
      { id: DR_B, name: 'Dr B', billCount: 1, totalMinor: 360000 },
      { id: DR_A, name: 'Dr A', billCount: 1, totalMinor: 80000 },
      { id: null, name: 'No doctor', billCount: 1, totalMinor: 40000 },
    ]);
  });

  it('adds up each service across bills', async () => {
    const res = await reportsService.revenue(ctx, { from: '2026-11-01', to: '2026-11-09' });
    expect(res.byService.find((s) => s.code === 'CBC')).toEqual({ serviceId: 's-cbc', code: 'CBC', name: 'Blood count', category: 'LAB_TEST', quantity: 3, totalMinor: 90000 });
    expect(res.byService[0]?.code).toBe('BED');
  });
});

describe('date range', () => {
  it('refuses an end before the start, and more than a year', () => {
    expect(rangeQuery.safeParse({ from: '2026-11-09', to: '2026-11-01' }).success).toBe(false);
    expect(rangeQuery.safeParse({ from: '2025-01-01', to: '2026-11-01' }).success).toBe(false);
    expect(rangeQuery.safeParse({ from: '2026-11-01', to: '2026-11-01' }).success).toBe(true);
  });
});

describe('bed occupancy', () => {
  it('counts beds by status overall and per ward', async () => {
    mocked(bedsService.occupancyCounts).mockResolvedValueOnce([
      { wardId: 'w2', wardName: 'ICU', status: 'OCCUPIED', count: 2 },
      { wardId: 'w2', wardName: 'ICU', status: 'FREE', count: 1 },
      { wardId: 'w1', wardName: 'General', status: 'CLEANING', count: 1 },
      { wardId: 'w1', wardName: 'General', status: 'RESERVED', count: 1 },
      { wardId: 'w1', wardName: 'General', status: 'OCCUPIED', count: 1 },
    ]);
    const res = await reportsService.bedOccupancy(ctx);
    expect(res).toMatchObject({ totalBeds: 6, occupiedBeds: 3, freeBeds: 1, reservedBeds: 1, cleaningBeds: 1, occupancyPercent: 50 });
    expect(res.byWard.map((w) => [w.wardName, w.totalBeds, w.occupiedBeds, w.occupancyPercent])).toEqual([
      ['General', 3, 1, 33.3],
      ['ICU', 3, 2, 66.7],
    ]);
  });

  it('shows 0% when there are no beds', () => {
    expect(percent(0, 0)).toBe(0);
  });
});

describe('pharmacy', () => {
  it('reads sales for the range and stock against the local date', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-10T20:00:00Z'));
    const sales = { saleCount: 4, salesMinor: 120000, taxMinor: 6000, returnsMinor: 10000, netMinor: 110000, byMedicine: [] };
    const stock = { batchCount: 9, costValueMinor: 500000, mrpValueMinor: 800000, expiredCostValueMinor: 2000 };
    mocked(pharmacyService.salesSummary).mockResolvedValueOnce(sales);
    mocked(pharmacyService.stockValue).mockResolvedValueOnce(stock);
    const res = await reportsService.pharmacy(ctx, { from: '2026-11-01', to: '2026-11-10' });
    vi.useRealTimers();
    expect(pharmacyService.stockValue).toHaveBeenCalledWith(ctx, '2026-11-11');
    expect(res).toEqual({ from: '2026-11-01', to: '2026-11-10', ...sales, stock });
  });
});

describe('pending dues', () => {
  const patient = { id: 'p1', mrn: 'MRN-1', fullName: 'Asha Rao' };
  const row = (billId: string, p = patient) => ({ billId, billNumber: `B-${billId}`, patient: p, finalisedAt: new Date('2026-11-01T06:00:00Z'), totalMinor: 10000, paidMinor: 4000, dueMinor: 6000 });

  it("uses billing's bill balances and counts days outstanding", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-11T07:00:00Z'));
    mocked(billingService.pendingDues).mockResolvedValueOnce({ rows: [row('1')], total: 1, dueMinor: 6000 });
    const res = await reportsService.pendingDues(ctx, { page: 1, pageSize: 25, search: undefined, sort: undefined, from: undefined, to: undefined });
    vi.useRealTimers();
    expect(billingService.pendingDues).toHaveBeenCalledWith(ctx, expect.objectContaining({ page: 1, pageSize: 25 }), {});
    expect(res.data[0]).toMatchObject({ dueMinor: 6000, daysOutstanding: 10 });
    expect(res.meta).toEqual({ page: 1, pageSize: 25, total: 1 });
    expect(res.summary).toEqual({ billCount: 1, dueMinor: 6000 });
  });

  it('filters by finalised date in the hospital time zone', async () => {
    mocked(billingService.pendingDues).mockResolvedValueOnce({ rows: [], total: 0, dueMinor: 0 });
    await reportsService.pendingDues(ctx, { page: 1, pageSize: 25, search: undefined, sort: undefined, from: '2026-11-01', to: undefined });
    expect(billingService.pendingDues).toHaveBeenCalledWith(ctx, expect.anything(), { start: new Date('2026-10-31T18:30:00.000Z'), end: undefined });
  });

  it('audits each patient shown once, with the patient id', async () => {
    const other = { id: 'p2', mrn: 'MRN-2', fullName: 'Ravi Kumar' };
    mocked(billingService.pendingDues).mockResolvedValueOnce({ rows: [row('1'), row('2'), row('3', other)], total: 3, dueMinor: 18000 });
    await reportsService.pendingDues(ctx, { page: 1, pageSize: 25, search: undefined, sort: undefined, from: undefined, to: undefined });
    expect(auditService.record).toHaveBeenCalledTimes(2);
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'read', patientId: 'p1', summary: 'Viewed pending dues of Asha Rao (MRN-1)' }));
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ patientId: 'p2' }));
  });

  it('exports up to the limit, largest first, and audits the export', async () => {
    mocked(billingService.pendingDues).mockResolvedValueOnce({ rows: [row('1')], total: 1, dueMinor: 6000 });
    await reportsService.pendingDuesForExport(ctx, { search: undefined, from: undefined, to: undefined });
    expect(billingService.pendingDues).toHaveBeenCalledWith(ctx, expect.objectContaining({ page: 1, pageSize: 5000, sort: undefined }), {});
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ patientId: 'p1', summary: 'Exported pending dues of Asha Rao (MRN-1)' }));
  });
});
