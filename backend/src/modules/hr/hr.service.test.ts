import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../../common/file-storage.ts', () => ({ fileStorage: { put: vi.fn(), read: vi.fn() }, detectFileType: vi.fn(() => null) }));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata' })),
    getDepartment: vi.fn(async () => ({ id: 'dept-1' })),
    nextId: vi.fn(async () => 'PAY-2026-000001'),
  },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../staff/index.ts', () => ({
  staffService: {
    names: vi.fn(async (_ctx: unknown, ids: string[]) => new Map(ids.map((id) => [id, `Name ${id}`]))),
    list: vi.fn(async () => ({ data: [{ id: 'staff-me' }], meta: { page: 1, pageSize: 1, total: 1 } })),
  },
}));

const NOW = new Date('2026-12-06T06:00:00Z');

const leaveType = (o: Record<string, unknown> = {}) => ({ id: 'lt-1', code: 'CL', name: 'Casual leave', yearlyQuota: 12, isPaid: true, isActive: true, version: 1, ...o });

function leave(o: Record<string, unknown> = {}) {
  return {
    id: 'leave-1',
    branchId: 'b',
    staffId: 'staff-other',
    leaveTypeId: 'lt-1',
    fromDate: new Date('2026-12-10T00:00:00Z'),
    toDate: new Date('2026-12-11T00:00:00Z'),
    halfDay: false,
    days: 2,
    reason: null,
    status: 'PENDING',
    appliedBy: 'user-other',
    decidedBy: null,
    decidedAt: null,
    decisionNote: null,
    createdAt: NOW,
    version: 1,
    leaveType: leaveType(),
    ...o,
  };
}

function attendanceRow(o: Record<string, unknown> = {}) {
  return { id: 'att-1', staffId: 'staff-me', workDate: new Date('2026-12-06T00:00:00Z'), checkInAt: new Date('2026-12-06T04:11:00Z'), checkOutAt: null, source: 'SELF', note: null, version: 1, ...o };
}

vi.mock('./hr.repository.ts', () => ({
  hrRepository: {
    lockStaffLeave: vi.fn(),
    findLeaveType: vi.fn(async () => leaveType()),
    listLeaveTypes: vi.fn(async () => [leaveType()]),
    activeLeaveBetween: vi.fn(async () => []),
    createLeave: vi.fn(async (data: Record<string, unknown>) => leave({ ...data, leaveType: leaveType() })),
    findLeave: vi.fn(async () => leave()),
    updateLeave: vi.fn(async (_id: string, data: Record<string, unknown>) => leave(data)),
    findShifts: vi.fn(async () => [{ id: 'sh-1', name: 'Night', startMinute: 1200, endMinute: 480, isActive: true }]),
    replaceRoster: vi.fn(),
    rosterForDepartment: vi.fn(async () => []),
    rosterForStaff: vi.fn(async () => []),
    findRun: vi.fn(),
    updateRun: vi.fn(),
    replacePayslips: vi.fn(),
    findAttendance: vi.fn(async () => null),
    findOpenAttendance: vi.fn(async () => null),
    createAttendance: vi.fn(async (data: Record<string, unknown>) => ({ id: "att-1", note: null, version: 1, checkOutAt: null, ...data })),
    updateAttendance: vi.fn(async (_id: string, data: Record<string, unknown>) => ({ ...attendanceRow(), ...data, version: 2 })),
  },
}));

const { hrService, computePayslip, dayStatus, findOverlaps, leaveDays, shiftSpan } = await import('./hr.service.ts');
const { hrRepository: repo } = await import('./hr.repository.ts');

const ctx = makeCtx(['hr.leave.apply', 'hr.leave.approve']);

beforeEach(() => vi.clearAllMocks());

describe('roster rules', () => {
  it('a shift ending at or before its start ends the next day', () => {
    const night = shiftSpan('2026-12-07', { startMinute: 20 * 60, endMinute: 8 * 60 });
    expect(night.end - night.start).toBe(12 * 60);
  });

  it('finds a night shift overlapping the next morning', () => {
    const night = { id: 'n', name: 'Night', startMinute: 1200, endMinute: 480 };
    const morning = { id: 'm', name: 'Morning', startMinute: 420, endMinute: 840 };
    const evening = { id: 'e', name: 'Evening', startMinute: 840, endMinute: 1200 };
    const overlaps = findOverlaps([
      { staffId: 's1', dutyDate: '2026-12-07', shift: night },
      { staffId: 's1', dutyDate: '2026-12-08', shift: morning },
      { staffId: 's1', dutyDate: '2026-12-08', shift: evening },
    ]);
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]!.second.shift.name).toBe('Morning');
  });

  it('refuses duties outside the week', async () => {
    await expect(
      hrService.saveRoster(ctx, { departmentId: 'dept-1', weekStart: '2026-12-07', entries: [{ staffId: 's1', shiftId: 'sh-1', dutyDate: '2026-12-14' }] }),
    ).rejects.toMatchObject({ code: 'OUTSIDE_WEEK' });
  });
});

describe('leave', () => {
  it('counts inclusive days and half days', () => {
    expect(leaveDays('2026-12-10', '2026-12-12', false)).toBe(3);
    expect(leaveDays('2026-12-10', '2026-12-10', true)).toBe(0.5);
  });

  it('refuses an application over the remaining balance', async () => {
    vi.mocked(repo.activeLeaveBetween).mockResolvedValueOnce([]).mockResolvedValueOnce([leave({ status: 'APPROVED', fromDate: new Date('2026-03-01T00:00:00Z'), toDate: new Date('2026-03-10T00:00:00Z') })] as never);
    await expect(
      hrService.applyLeave(ctx, { staffId: null, leaveTypeId: 'lt-1', fromDate: '2026-12-10', toDate: '2026-12-12', halfDay: false, reason: null }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_BALANCE' });
  });

  it('applies for own leave as PENDING', async () => {
    const result = await hrService.applyLeave(ctx, { staffId: null, leaveTypeId: 'lt-1', fromDate: '2026-12-10', toDate: '2026-12-11', halfDay: false, reason: null });
    expect(vi.mocked(repo.createLeave).mock.calls[0]![0]).toMatchObject({ staffId: 'staff-me', days: 2 });
    expect(result.status).toBe('PENDING');
  });

  it('refuses applying for someone else without hr.leave.approve', async () => {
    await expect(
      hrService.applyLeave(makeCtx(['hr.leave.apply']), { staffId: 'staff-other', leaveTypeId: 'lt-1', fromDate: '2026-12-10', toDate: '2026-12-10', halfDay: false, reason: null }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('refuses overlapping applications', async () => {
    vi.mocked(repo.activeLeaveBetween).mockResolvedValueOnce([leave()] as never);
    await expect(
      hrService.applyLeave(ctx, { staffId: null, leaveTypeId: 'lt-1', fromDate: '2026-12-10', toDate: '2026-12-10', halfDay: false, reason: null }),
    ).rejects.toMatchObject({ code: 'LEAVE_OVERLAP' });
  });

  it('the applicant cannot approve their own leave', async () => {
    vi.mocked(repo.findLeave).mockResolvedValueOnce(leave({ staffId: 'staff-me' }) as never);
    await expect(hrService.decideLeave(ctx, 'leave-1', 1, 'APPROVED', null)).rejects.toMatchObject({ code: 'SELF_APPROVAL' });
  });

  it('approves someone else\'s pending leave', async () => {
    const result = await hrService.decideLeave(ctx, 'leave-1', 1, 'APPROVED', null);
    expect(vi.mocked(repo.updateLeave).mock.calls[0]![1]).toMatchObject({ status: 'APPROVED', decidedBy: ctx.user.id });
    expect(result.status).toBe('APPROVED');
  });

  it('refuses deciding a leave that is not pending', async () => {
    vi.mocked(repo.findLeave).mockResolvedValueOnce(leave({ status: 'CANCELLED' }) as never);
    await expect(hrService.decideLeave(ctx, 'leave-1', 1, 'REJECTED', null)).rejects.toMatchObject({ code: 'LEAVE_NOT_PENDING' });
  });
});

describe('payroll', () => {
  const structure = { basicMinor: 3_000_000, pfRateBp: 1200, esiRateBp: 75, allowances: [{ name: 'HRA', amountMinor: 1_200_000 }], deductions: [{ name: 'Canteen', amountMinor: 50_000 }] };

  it('pays the full month with no absences', () => {
    const p = computePayslip(structure, 30, 0, 0);
    expect(p.grossMinor).toBe(4_200_000);
    expect(p.deductions).toEqual([
      { name: 'Provident fund', amountMinor: 360_000 },
      { name: 'ESI', amountMinor: 31_500 },
      { name: 'Canteen', amountMinor: 50_000 },
    ]);
    expect(p.netMinor).toBe(4_200_000 - 441_500);
  });

  it('prorates by absences and unpaid leave, including half days', () => {
    const p = computePayslip(structure, 30, 2, 1.5);
    expect(p.payableDays).toBe(26.5);
    expect(p.earnings[0]).toEqual({ name: 'Basic', amountMinor: Math.round((3_000_000 * 265) / 300) });
    expect(Number.isInteger(p.netMinor)).toBe(true);
  });

  it('a finalised run cannot be recomputed', async () => {
    vi.mocked(repo.findRun).mockResolvedValueOnce({ id: 'run-1', status: 'FINALISED', version: 2, payslips: [] } as never);
    await expect(hrService.recomputeRun(ctx, 'run-1', 2)).rejects.toMatchObject({ code: 'RUN_LOCKED' });
  });

  it('refuses a stale version', async () => {
    vi.mocked(repo.findRun).mockResolvedValueOnce({ id: 'run-1', status: 'DRAFT', version: 3, payslips: [] } as never);
    await expect(hrService.finaliseRun(ctx, 'run-1', 2)).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });

  it('refuses finalising a run with no payslips', async () => {
    vi.mocked(repo.findRun).mockResolvedValueOnce({ id: 'run-1', status: 'DRAFT', version: 1, payslips: [] } as never);
    await expect(hrService.finaliseRun(ctx, 'run-1', 1)).rejects.toMatchObject({ code: 'RUN_EMPTY' });
  });
});

describe('dayStatus', () => {
  const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 3, h, m));
  const base = { leave: null, rostered: true, past: true };

  it('is present for a full day of work, and while still checked in', () => {
    expect(dayStatus({ ...base, mark: { checkInAt: at(3), checkOutAt: at(11) } })).toBe('PRESENT');
    expect(dayStatus({ ...base, mark: { checkInAt: at(3), checkOutAt: null } })).toBe('PRESENT');
  });

  it('is a half day when checked out before 4.5 hours, or on approved half-day leave', () => {
    expect(dayStatus({ ...base, mark: { checkInAt: at(3), checkOutAt: at(7) } })).toBe('HALF_DAY');
    expect(dayStatus({ ...base, mark: { checkInAt: at(3), checkOutAt: at(11) }, leave: { halfDay: true } })).toBe('HALF_DAY');
    expect(dayStatus({ ...base, mark: null, leave: { halfDay: true } })).toBe('HALF_DAY');
  });

  it('is leave, absent or off without a check-in', () => {
    expect(dayStatus({ ...base, mark: null, leave: { halfDay: false } })).toBe('LEAVE');
    expect(dayStatus({ ...base, mark: null })).toBe('ABSENT');
    expect(dayStatus({ ...base, mark: null, past: false })).toBe('OFF');
    expect(dayStatus({ ...base, mark: null, rostered: false })).toBe('OFF');
  });
});

describe('attendance', () => {
  afterEach(() => vi.useRealTimers());

  it('files a check-in near midnight IST under the hospital-local day, not the UTC day', async () => {
    // 00:20 IST on 7 Dec is still 6 Dec in UTC.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-06T18:50:00Z'));
    const result = await hrService.selfIn(ctx, null);
    expect(vi.mocked(repo.findAttendance).mock.calls[0]![1]).toEqual(new Date('2026-12-07T00:00:00Z'));
    expect(vi.mocked(repo.createAttendance).mock.calls[0]![0]).toMatchObject({ staffId: 'staff-me', workDate: new Date('2026-12-07T00:00:00Z'), source: 'SELF' });
    expect(result.workDate).toBe('2026-12-07');
  });

  it('refuses a second check-in on the same day, saying when the first was', async () => {
    vi.mocked(repo.findAttendance).mockResolvedValueOnce(attendanceRow() as never);
    await expect(hrService.selfIn(ctx, null)).rejects.toMatchObject({ code: 'ALREADY_CHECKED_IN', message: 'Already checked in today at 09:41.' });
    expect(repo.createAttendance).not.toHaveBeenCalled();
  });

  it('refuses checking out without a check-in', async () => {
    await expect(hrService.selfOut(ctx, null)).rejects.toMatchObject({ code: 'NOT_CHECKED_IN' });
    expect(repo.updateAttendance).not.toHaveBeenCalled();
  });

  it('refuses a second check-out once the day is closed', async () => {
    vi.mocked(repo.findAttendance).mockResolvedValueOnce(attendanceRow({ checkOutAt: new Date('2026-12-06T12:35:00Z') }) as never);
    await expect(hrService.selfOut(ctx, null)).rejects.toMatchObject({ code: 'ALREADY_CHECKED_OUT', message: 'Already checked out today at 18:05.' });
  });

  it('refuses a check-out before the check-in', async () => {
    vi.mocked(repo.findOpenAttendance).mockResolvedValueOnce(attendanceRow() as never);
    await expect(
      hrService.markOut(ctx, { staffId: 'staff-me', at: new Date('2026-12-06T04:00:00Z'), note: null }),
    ).rejects.toMatchObject({ code: 'INVALID_TIME' });
  });

  it('closes an open night-shift check-in the next morning, pinned to its version', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-07T03:00:00Z')); // 08:30 IST
    vi.mocked(repo.findOpenAttendance).mockResolvedValueOnce(attendanceRow({ checkInAt: new Date('2026-12-06T14:30:00Z'), version: 4 }) as never);
    const result = await hrService.selfOut(ctx, null);
    expect(vi.mocked(repo.findOpenAttendance).mock.calls[0]![1]).toEqual(new Date('2026-12-06T00:00:00Z'));
    expect(vi.mocked(repo.updateAttendance).mock.calls[0]![3]).toBe(4);
    expect(result.checkOutAt).toEqual(new Date('2026-12-07T03:00:00Z'));
  });

  it('does not close a check-in left open for days', async () => {
    vi.mocked(repo.findOpenAttendance).mockResolvedValueOnce(attendanceRow({ checkInAt: new Date('2026-12-04T04:00:00Z') }) as never);
    await expect(hrService.markOut(ctx, { staffId: 'staff-me', at: new Date('2026-12-06T05:00:00Z'), note: null })).rejects.toMatchObject({ code: 'NOT_CHECKED_IN' });
  });
});
