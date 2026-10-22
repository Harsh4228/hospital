import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../common/errors.ts';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', async () => {
  const actual = await vi.importActual<typeof import('../../audit/audit.service.ts')>('../../audit/audit.service.ts');
  return { auditService: { record: vi.fn() }, diffChanges: actual.diffChanges };
});
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    getDepartment: vi.fn(),
    departmentNames: vi.fn(async () => new Map()),
    getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })),
  },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { get: vi.fn() } }));
vi.mock('./staff.repository.ts', () => ({
  staffRepository: {
    find: vi.fn(),
    findWithDetails: vi.fn(),
    findByUserId: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    listFees: vi.fn(async () => []),
    replaceFees: vi.fn(),
    listSchedule: vi.fn(async () => []),
    replaceSchedule: vi.fn(),
    findOverlappingLeave: vi.fn(),
    createLeave: vi.fn(),
  },
}));

const { staffService } = await import('./staff.service.ts');
const { staffRepository: repo } = await import('./staff.repository.ts');
const { settingsService } = await import('../settings/index.ts');
const { usersService } = await import('../auth/index.ts');

const ctx = makeCtx(['staff.manage', 'staff.schedules.manage']);
const doctor = { id: 's1', fullName: 'Dr. Mehta', staffType: 'DOCTOR', departmentId: null, userId: null, joinedOn: null, isActive: true, version: 1 };

beforeEach(() => {
  vi.mocked(repo.find).mockResolvedValue(doctor as never);
  vi.mocked(repo.findWithDetails).mockResolvedValue({ ...doctor, fees: [], schedules: [], leaves: [] } as never);
});

describe('staffService', () => {
  it('rejects a department from another branch', async () => {
    vi.mocked(settingsService.getDepartment).mockResolvedValue(null);
    await expect(staffService.create(ctx, { fullName: 'X', staffType: 'NURSE', departmentId: 'd-elsewhere' } as never)).rejects.toMatchObject({
      code: 'INVALID_DEPARTMENT',
    });
  });

  it('links a login account to one staff member only', async () => {
    vi.mocked(usersService.get).mockResolvedValue({ id: 'u1' } as never);
    vi.mocked(repo.findByUserId).mockResolvedValue({ id: 's2', fullName: 'Nurse Priya' } as never);
    await expect(staffService.update(ctx, 's1', { userId: 'u1', version: 1 })).rejects.toMatchObject({ code: 'USER_ALREADY_LINKED' });
  });

  it('turns an unknown login account into a clear error', async () => {
    vi.mocked(usersService.get).mockRejectedValue(new AppError(404, 'NOT_FOUND', 'User not found.'));
    await expect(staffService.update(ctx, 's1', { userId: 'missing', version: 1 })).rejects.toMatchObject({ code: 'INVALID_USER' });
  });

  it('gives consultation fees to doctors only', async () => {
    vi.mocked(repo.find).mockResolvedValue({ ...doctor, staffType: 'NURSE' } as never);
    await expect(staffService.setFees(ctx, 's1', { fees: [{ visitType: 'NEW', feeMinor: 50000 }], version: 1 })).rejects.toMatchObject({ code: 'NOT_A_DOCTOR' });
  });

  it('stores schedule times as minutes after midnight', async () => {
    await staffService.setSchedule(ctx, 's1', { sessions: [{ dayOfWeek: 1, startTime: 540, endTime: 780, slotMinutes: 15, room: 'OPD 4' }], version: 1 });
    expect(repo.replaceSchedule).toHaveBeenCalledWith('s1', [expect.objectContaining({ startMinute: 540, endMinute: 780, slotMinutes: 15 })], expect.anything());
  });

  it('refuses overlapping leave', async () => {
    vi.mocked(repo.findOverlappingLeave).mockResolvedValue({ startDate: new Date('2026-11-01'), endDate: new Date('2026-11-03') } as never);
    await expect(staffService.addLeave(ctx, 's1', { startDate: '2026-11-02', endDate: '2026-11-04', reason: null })).rejects.toMatchObject({
      code: 'LEAVE_OVERLAPS',
    });
    expect(repo.createLeave).not.toHaveBeenCalled();
  });
});
