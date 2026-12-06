import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../settings/index.ts', () => ({ settingsService: { getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })) } }));
vi.mock('../reports/index.ts', () => ({ reportsService: { revenue: vi.fn(), bedOccupancy: vi.fn() } }));
vi.mock('../opd/index.ts', () => ({ opdService: { visitCounts: vi.fn() } as Record<string, unknown> }));
vi.mock('../ipd/index.ts', () => ({ ipdService: { countMovements: vi.fn() } as Record<string, unknown> }));
vi.mock('../billing/index.ts', () => ({ billingService: {} as Record<string, unknown> }));
vi.mock('../pharmacy/index.ts', () => ({ pharmacyService: { salesSummary: vi.fn() } }));
vi.mock('../lab/index.ts', () => ({ labService: {} as Record<string, unknown> }));
vi.mock('../radiology/index.ts', () => ({ radiologyService: {} as Record<string, unknown> }));
vi.mock('../emergency/index.ts', () => ({ emergencyService: {} as Record<string, unknown> }));
vi.mock('../appointments/index.ts', () => ({ appointmentsService: {} as Record<string, unknown> }));
vi.mock('../staff/index.ts', () => ({ staffService: { namesWithDepartment: vi.fn(async () => new Map()) } }));

const { reportsService } = await import('../reports/index.ts');
const { opdService } = await import('../opd/index.ts');
const { ipdService } = await import('../ipd/index.ts');
const { billingService } = await import('../billing/index.ts');
const { pharmacyService } = await import('../pharmacy/index.ts');
const { emergencyService } = await import('../emergency/index.ts');
const { appointmentsService } = await import('../appointments/index.ts');
const { staffService } = await import('../staff/index.ts');
const { misService, previousPeriod, splitIcd, daysOf } = await import('./mis.service.ts');
const { misRangeQuery } = await import('./mis.schemas.ts');

const ctx = makeCtx(['mis.read']);
const mocked = <T>(fn: T) => vi.mocked(fn as never) as unknown as ReturnType<typeof vi.fn>;
const loose = (s: unknown) => s as Record<string, unknown>;
const DR_A = '00000000-0000-7000-8000-00000000a001';
const DR_B = '00000000-0000-7000-8000-00000000a002';

const revenue = (totalMinor: number) => ({
  from: '',
  to: '',
  billCount: 1,
  totalMinor,
  byDepartment: [{ id: 'd1', name: 'Medicine', billCount: 1, totalMinor }],
  byDoctor: [{ id: DR_A, name: 'Dr Meera Iyer', billCount: 1, totalMinor }],
  byService: [
    { serviceId: 's1', code: 'CONS', name: 'Consultation', category: 'CONSULTATION', quantity: 1, totalMinor: totalMinor / 2 },
    { serviceId: 's2', code: 'CBC', name: 'CBC', category: 'LAB_TEST', quantity: 2, totalMinor: totalMinor / 4 },
    { serviceId: 's3', code: 'LFT', name: 'LFT', category: 'LAB_TEST', quantity: 1, totalMinor: totalMinor / 4 },
  ],
});

function baseMocks() {
  mocked(opdService.visitCounts).mockResolvedValueOnce({ visits: 40, completed: 38 }).mockResolvedValueOnce({ visits: 30, completed: 30 });
  mocked(ipdService.countMovements).mockResolvedValueOnce({ admissions: 5, discharges: 4 }).mockResolvedValueOnce({ admissions: 3, discharges: 3 });
  mocked(reportsService.revenue).mockResolvedValueOnce(revenue(80000)).mockResolvedValueOnce(revenue(40000));
  mocked(pharmacyService.salesSummary).mockResolvedValue({ saleCount: 1, salesMinor: 1000, taxMinor: 0, returnsMinor: 100, netMinor: 900, byMedicine: [] });
  mocked(reportsService.bedOccupancy).mockResolvedValue({ at: new Date(), totalBeds: 10, occupiedBeds: 7, freeBeds: 3, reservedBeds: 0, cleaningBeds: 0, occupancyPercent: 70, byWard: [] });
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const s of [billingService, emergencyService, appointmentsService]) for (const k of Object.keys(s)) delete loose(s)[k];
  delete loose(opdService).doctorStats;
  delete loose(opdService).visitsByDay;
  delete loose(opdService).diagnosisCounts;
  delete loose(ipdService).dischargeDiagnosisCounts;
});

describe('helpers', () => {
  it('takes the previous period of the same length', () => {
    expect(previousPeriod('2026-11-01', '2026-11-30')).toEqual({ from: '2026-10-02', to: '2026-10-31' });
    expect(previousPeriod('2026-03-01', '2026-03-01')).toEqual({ from: '2026-02-28', to: '2026-02-28' });
  });

  it('lists every day of a range', () => {
    expect(daysOf('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('splits a leading ICD-10 code from diagnosis text', () => {
    expect(splitIcd('E11.9 Type 2 diabetes')).toEqual({ icdCode: 'E11.9', diagnosis: 'Type 2 diabetes' });
    expect(splitIcd('j18.9 - Pneumonia')).toEqual({ icdCode: 'J18.9', diagnosis: 'Pneumonia' });
    expect(splitIcd('  Viral   fever ')).toEqual({ icdCode: null, diagnosis: 'Viral fever' });
  });

  it('rejects a reversed or too long range', () => {
    expect(misRangeQuery.safeParse({ from: '2026-11-02', to: '2026-11-01' }).success).toBe(false);
    expect(misRangeQuery.safeParse({ from: '2025-01-01', to: '2026-12-01' }).success).toBe(false);
    expect(misRangeQuery.safeParse({ from: '2026-11-01', to: '2026-11-30' }).success).toBe(true);
  });
});

describe('dashboard', () => {
  it('compares with the previous period and marks missing sources not available', async () => {
    baseMocks();
    const res = await misService.dashboard(ctx, { from: '2026-11-01', to: '2026-11-03' });

    expect(reportsService.revenue).toHaveBeenCalledWith(ctx, { from: '2026-11-01', to: '2026-11-03' });
    expect(reportsService.revenue).toHaveBeenCalledWith(ctx, { from: '2026-10-29', to: '2026-10-31' });
    expect(res.metrics.opdVisits).toEqual({ current: 40, previous: 30 });
    expect(res.metrics.revenueMinor).toEqual({ current: 80000, previous: 40000 });
    expect(res.metrics.pharmacySalesMinor).toEqual({ current: 900, previous: 900 });
    expect(res.metrics.collectedMinor).toEqual({ current: null, previous: null });
    expect(res.erByTriage).toBeNull();
    expect(res.bedOccupancy).toEqual({ totalBeds: 10, occupiedBeds: 7, occupancyPercent: 70 });
    expect(res.revenueByServiceType).toEqual([
      { category: 'CONSULTATION', quantity: 1, totalMinor: 40000 },
      { category: 'LAB_TEST', quantity: 3, totalMinor: 40000 },
    ]);
    expect(res.trend).toHaveLength(3);
    expect(res.trend[0]).toEqual({ day: '2026-11-01', revenueMinor: null, opdVisits: null });
    expect(res.unavailable).toEqual(['alosDays', 'collectedMinor', 'erCases', 'footfallTrend', 'imagingStudies', 'labTests', 'revenueTrend']);
  });

  it('uses the optional aggregates once they are exported', async () => {
    baseMocks();
    loose(billingService).collectionsTotal = vi.fn(async () => ({ receivedMinor: 5000, refundedMinor: 500, netMinor: 4500 }));
    loose(billingService).revenueByDay = vi.fn(async () => [{ day: '2026-11-02', totalMinor: 7000 }]);
    loose(opdService).visitsByDay = vi.fn(async () => [{ day: '2026-11-01', visits: 9 }]);
    loose(emergencyService).casesByTriage = vi.fn(async () => [
      { triageLevel: 1, count: 2 },
      { triageLevel: 3, count: 5 },
    ]);

    const res = await misService.dashboard(ctx, { from: '2026-11-01', to: '2026-11-02' });

    expect(res.metrics.collectedMinor).toEqual({ current: 4500, previous: 4500 });
    expect(res.metrics.erCases).toEqual({ current: 7, previous: 7 });
    expect(res.erByTriage).toEqual([
      { key: '1', count: 2 },
      { key: '2', count: 0 },
      { key: '3', count: 5 },
      { key: '4', count: 0 },
      { key: '5', count: 0 },
    ]);
    expect(res.trend).toEqual([
      { day: '2026-11-01', revenueMinor: 0, opdVisits: 9 },
      { day: '2026-11-02', revenueMinor: 7000, opdVisits: 0 },
    ]);
    expect(res.unavailable).not.toContain('collectedMinor');
    expect(res.unavailable).not.toContain('revenueTrend');
  });
});

describe('doctor performance', () => {
  it('joins revenue, visits and waiting time per doctor', async () => {
    mocked(reportsService.revenue).mockResolvedValueOnce(revenue(60000));
    loose(opdService).doctorStats = vi.fn(async () => [
      { doctorId: DR_A, visits: 10, completed: 9, admissionsAdvised: 2 },
      { doctorId: DR_B, visits: 4, completed: 4, admissionsAdvised: 0 },
    ]);
    loose(appointmentsService).waitingTimes = vi.fn(async () => [{ doctorId: DR_A, seen: 9, averageWaitMinutes: 18 }]);
    mocked(staffService.namesWithDepartment).mockResolvedValueOnce(new Map([[DR_B, { name: 'Dr Arjun Rao', departmentId: null }]]));

    const res = await misService.doctorPerformance(ctx, { from: '2026-11-01', to: '2026-11-30' });

    expect(res.unavailable).toEqual([]);
    expect(res.doctors).toEqual([
      { doctorId: DR_A, name: 'Dr Meera Iyer', visits: 10, completed: 9, admissionsAdvised: 2, averageWaitMinutes: 18, revenueMinor: 60000 },
      { doctorId: DR_B, name: 'Dr Arjun Rao', visits: 4, completed: 4, admissionsAdvised: 0, averageWaitMinutes: null, revenueMinor: 0 },
    ]);
  });

  it('shows revenue only when the visit and wait aggregates are missing', async () => {
    mocked(reportsService.revenue).mockResolvedValueOnce(revenue(60000));
    const res = await misService.doctorPerformance(ctx, { from: '2026-11-01', to: '2026-11-30' });
    expect(res.unavailable).toEqual(['averageWaitMinutes', 'visits']);
    expect(res.doctors[0]).toMatchObject({ name: 'Dr Meera Iyer', visits: null, revenueMinor: 60000 });
  });
});

describe('disease statistics', () => {
  it('merges OPD and IPD diagnoses by ICD code, else by text', async () => {
    loose(opdService).diagnosisCounts = vi.fn(async () => [
      { diagnosis: 'Viral fever', count: 12 },
      { diagnosis: 'E11.9 Type 2 diabetes', count: 5 },
    ]);
    loose(ipdService).dischargeDiagnosisCounts = vi.fn(async () => [
      { diagnosis: 'E11.9 - Diabetes mellitus type 2', count: 2 },
      { diagnosis: 'viral fever', count: 1 },
    ]);

    const res = await misService.diseaseStats(ctx, { from: '2026-11-01', to: '2026-11-30' });

    expect(res.unavailable).toEqual([]);
    expect(res.diseases).toEqual([
      { diagnosis: 'Viral fever', icdCode: null, opdCount: 12, ipdCount: 1, total: 13 },
      { diagnosis: 'Type 2 diabetes', icdCode: 'E11.9', opdCount: 5, ipdCount: 2, total: 7 },
    ]);
  });

  it('returns nothing, and says why, when neither source is exported', async () => {
    const res = await misService.diseaseStats(ctx, { from: '2026-11-01', to: '2026-11-30' });
    expect(res).toEqual({ from: '2026-11-01', to: '2026-11-30', diseases: [], unavailable: ['ipdDiagnoses', 'opdDiagnoses'] });
  });
});
