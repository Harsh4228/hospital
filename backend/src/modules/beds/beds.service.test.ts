import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({
  auditService: {
    log: vi.fn(),
    record: vi.fn(),
  },
}));

vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({
      id,
      uhid: 'UHID-001',
      name: 'John Doe',
      gender: 'MALE',
      ageYears: 35,
    })),
    briefs: vi.fn(async (_ctx: unknown, ids: string[]) =>
      ids.map((id) => ({
        id,
        uhid: 'UHID-001',
        name: 'John Doe',
        gender: 'MALE',
        ageYears: 35,
      })),
    ),
  },
}));

vi.mock('../settings/index.ts', () => ({
  settingsService: { getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })) },
}));

vi.mock('./beds.repository.ts', () => ({
  bedsRepository: {
    listWards: vi.fn(),
    findWardById: vi.fn(),
    findWardByCode: vi.fn(),
    createWard: vi.fn(),
    updateWard: vi.fn(),
    findRoomById: vi.fn(),
    findRoomByCode: vi.fn(),
    createRoom: vi.fn(),
    listBeds: vi.fn(),
    findBedById: vi.fn(),
    findBedByCode: vi.fn(),
    createBed: vi.fn(),
    updateBed: vi.fn(),
    conditionalUpdateBedStatus: vi.fn(),
    createAssignment: vi.fn(),
    closeActiveAssignment: vi.fn(),
    findActiveAssignmentByAdmission: vi.fn(),
    listAssignmentsForAdmission: vi.fn(),
    listTariffs: vi.fn(),
    findTariffForBedTypeAndDate: vi.fn(),
    createTariff: vi.fn(),
    closePreviousTariffs: vi.fn(),
  },
}));

import { bedsRepository as repo } from './beds.repository.ts';
import { bedsService } from './beds.service.ts';

describe('BedsService', () => {
  const ctx = makeCtx();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('assign', () => {
    it('assigns a FREE bed and creates assignment', async () => {
      vi.mocked(repo.conditionalUpdateBedStatus).mockResolvedValue(1);
      vi.mocked(repo.createAssignment).mockResolvedValue({
        id: 'asgn-1',
        hospitalId: ctx.user.hospitalId,
        branchId: ctx.user.branchId,
        bedId: 'bed-1',
        admissionId: 'adm-1',
        patientId: 'patient-1',
        from: new Date(),
        to: null,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 1,
        createdBy: ctx.user.id,
        updatedBy: ctx.user.id,
      });

      const assignment = await bedsService.assign(ctx, {
        bedId: 'bed-1',
        admissionId: 'adm-1',
        patientId: 'patient-1',
      });

      expect(assignment.id).toBe('asgn-1');
      expect(repo.conditionalUpdateBedStatus).toHaveBeenCalledWith(ctx.user.branchId, 'bed-1', 'FREE', 'OCCUPIED', expect.anything());
      expect(repo.createAssignment).toHaveBeenCalled();
    });

    it("refuses a bed in a ward kept for the other gender, before taking the bed", async () => {
      vi.mocked(repo.findBedById).mockResolvedValueOnce({ id: 'bed-1', room: { ward: { name: 'General ward (female)', gender: 'FEMALE' } } } as never);
      // The mocked patient is MALE.
      await expect(bedsService.assign(ctx, { bedId: 'bed-1', admissionId: 'adm-1', patientId: 'patient-1' })).rejects.toThrow(
        'General ward (female) is for female patients only. Choose a bed in another ward.',
      );
      expect(repo.conditionalUpdateBedStatus).not.toHaveBeenCalled();
    });

    it('lets a patient whose gender is not known into any ward', async () => {
      const { patientsService } = await import('../patients/index.ts');
      vi.mocked(patientsService.brief).mockResolvedValueOnce({ id: 'patient-1', gender: 'UNKNOWN' } as never);
      vi.mocked(repo.findBedById).mockResolvedValueOnce({ id: 'bed-1', room: { ward: { name: 'General ward (female)', gender: 'FEMALE' } } } as never);
      vi.mocked(repo.conditionalUpdateBedStatus).mockResolvedValue(1);
      vi.mocked(repo.createAssignment).mockResolvedValue({ id: 'asgn-1' } as never);
      await expect(bedsService.assign(ctx, { bedId: 'bed-1', admissionId: 'adm-1', patientId: 'patient-1' })).resolves.toMatchObject({ id: 'asgn-1' });
    });

    it('refuses double assignment when bed is no longer free', async () => {
      vi.mocked(repo.conditionalUpdateBedStatus).mockResolvedValue(0);

      await expect(
        bedsService.assign(ctx, {
          bedId: 'bed-1',
          admissionId: 'adm-1',
          patientId: 'patient-1',
        }),
      ).rejects.toThrow(/no longer free/);

      expect(repo.createAssignment).not.toHaveBeenCalled();
    });
  });

  describe('release', () => {
    it('sets bed to CLEANING and closes active assignment', async () => {
      vi.mocked(repo.conditionalUpdateBedStatus).mockResolvedValue(1);
      vi.mocked(repo.closeActiveAssignment).mockResolvedValue(1);

      await bedsService.release(ctx, {
        bedId: 'bed-1',
        admissionId: 'adm-1',
      });

      expect(repo.conditionalUpdateBedStatus).toHaveBeenCalledWith(ctx.user.branchId, 'bed-1', 'OCCUPIED', 'CLEANING', expect.anything());
      expect(repo.closeActiveAssignment).toHaveBeenCalledWith('bed-1', 'adm-1', expect.any(Date), expect.anything());
    });

    it('refuses to release a bed the admission no longer holds', async () => {
      vi.mocked(repo.closeActiveAssignment).mockResolvedValue(0);

      await expect(bedsService.release(ctx, { bedId: 'bed-1', admissionId: 'adm-1' })).rejects.toThrow(/no longer in that bed/);
      expect(repo.conditionalUpdateBedStatus).not.toHaveBeenCalled();
    });
  });

  describe('transfer', () => {
    it('closes old bed assignment and opens new assignment on free target bed', async () => {
      vi.mocked(repo.closeActiveAssignment).mockResolvedValue(1);
      vi.mocked(repo.conditionalUpdateBedStatus).mockResolvedValue(1);
      vi.mocked(repo.createAssignment).mockResolvedValue({
        id: 'asgn-2',
        hospitalId: ctx.user.hospitalId,
        branchId: ctx.user.branchId,
        bedId: 'bed-2',
        admissionId: 'adm-1',
        patientId: 'patient-1',
        from: new Date(),
        to: null,
        notes: 'Transferred',
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 1,
        createdBy: ctx.user.id,
        updatedBy: ctx.user.id,
      });

      const res = await bedsService.transfer(ctx, {
        fromBedId: 'bed-1',
        toBedId: 'bed-2',
        admissionId: 'adm-1',
        patientId: 'patient-1',
      });

      expect(res.id).toBe('asgn-2');
      expect(repo.conditionalUpdateBedStatus).toHaveBeenCalledWith(ctx.user.branchId, 'bed-1', 'OCCUPIED', 'CLEANING', expect.anything());
      expect(repo.closeActiveAssignment).toHaveBeenCalledWith('bed-1', 'adm-1', expect.any(Date), expect.anything());
      expect(repo.conditionalUpdateBedStatus).toHaveBeenCalledWith(ctx.user.branchId, 'bed-2', 'FREE', 'OCCUPIED', expect.anything());
    });

    it("refuses a move into a ward kept for the other gender", async () => {
      vi.mocked(repo.findBedById).mockResolvedValueOnce({ id: 'bed-2', room: { ward: { name: 'Female ward', gender: 'FEMALE' } } } as never);
      await expect(
        bedsService.transfer(ctx, { fromBedId: 'bed-1', toBedId: 'bed-2', admissionId: 'adm-1', patientId: 'patient-1' }),
      ).rejects.toThrow(/for female patients only/);
      expect(repo.conditionalUpdateBedStatus).not.toHaveBeenCalled();
    });

    it('refuses transfer if target bed is not free', async () => {
      vi.mocked(repo.closeActiveAssignment).mockResolvedValue(1);
      vi.mocked(repo.conditionalUpdateBedStatus).mockResolvedValue(0);

      await expect(
        bedsService.transfer(ctx, {
          fromBedId: 'bed-1',
          toBedId: 'bed-2',
          admissionId: 'adm-1',
          patientId: 'patient-1',
        }),
      ).rejects.toThrow(/new bed is no longer free/);
      // Nothing about the old bed changes when the new one cannot be taken.
      expect(repo.closeActiveAssignment).not.toHaveBeenCalled();
      expect(repo.createAssignment).not.toHaveBeenCalled();
    });
  });

  describe('chargeableDays', () => {
    it('calculates days with midnight rule and active tariffs', async () => {
      const from = new Date('2026-11-01T10:00:00Z');
      const to = new Date('2026-11-04T12:00:00Z'); // 3 days

      vi.mocked(repo.listAssignmentsForAdmission).mockResolvedValue([
        {
          id: 'asgn-1',
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          bedId: 'bed-1',
          admissionId: 'adm-1',
          patientId: 'patient-1',
          from,
          to,
          notes: null,
          createdAt: from,
          updatedAt: to,
          version: 1,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
          bed: {
            id: 'bed-1',
            code: 'ICU-01',
            bedType: 'ICU',
            room: {
              ward: { name: 'ICU Ward' },
            },
          } as any,
        },
      ]);

      vi.mocked(repo.listTariffs).mockResolvedValue([{
        id: 'tariff-1',
        hospitalId: ctx.user.hospitalId,
        branchId: ctx.user.branchId,
        bedType: 'ICU',
        dailyRateMinor: 500000, // 5000 Rs
        taxPercent: 5,
        effectiveFrom: new Date('2026-01-01'),
        effectiveTo: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 1,
        createdBy: ctx.user.id,
        updatedBy: ctx.user.id,
      }]);

      const result = await bedsService.chargeableDays(ctx, 'adm-1');

      expect(result.totalDays).toBe(3);
      expect(result.lines).toHaveLength(1);
      // 3 days * 5000 Rs = 15000 Rs (1,500,000 paise). 5% GST = 75,000 paise. Total = 1,575,000 paise.
      expect(result.lines[0]?.amountMinor).toBe(1575000);
      expect(result.totalMinor).toBe(1575000);
    });
  });

  describe('updateStatus', () => {
    it('updates status from CLEANING to FREE', async () => {
      const base = {
        id: 'bed-1',
        code: 'B-101',
        bedType: 'GENERAL',
        roomId: 'room-1',
        room: { name: 'Room 1', wardId: 'ward-1', ward: { name: 'General Ward' } },
        isActive: true,
        assignments: [],
      };
      vi.mocked(repo.findBedById)
        .mockResolvedValueOnce({ ...base, status: 'CLEANING', version: 1 } as any)
        .mockResolvedValueOnce({ ...base, status: 'FREE', version: 2, notes: null } as any);
      vi.mocked(repo.conditionalUpdateBedStatus).mockResolvedValue(1);

      const res = await bedsService.updateStatus(ctx, 'bed-1', { status: 'FREE' });
      expect(res.data.status).toBe('FREE');
      expect(repo.conditionalUpdateBedStatus).toHaveBeenCalledWith(ctx.user.branchId, 'bed-1', 'CLEANING', 'FREE', expect.anything(), undefined);
    });

    it('refuses the change when the bed was taken meanwhile', async () => {
      vi.mocked(repo.findBedById).mockResolvedValueOnce({ id: 'bed-1', code: 'B-101', status: 'FREE' } as any);
      vi.mocked(repo.conditionalUpdateBedStatus).mockResolvedValue(0);

      await expect(bedsService.updateStatus(ctx, 'bed-1', { status: 'RESERVED' })).rejects.toThrow(/changed while you were looking/);
    });

    it('refuses status update if bed is OCCUPIED', async () => {
      vi.mocked(repo.findBedById).mockResolvedValue({
        id: 'bed-1',
        status: 'OCCUPIED',
      } as any);

      await expect(bedsService.updateStatus(ctx, 'bed-1', { status: 'FREE' })).rejects.toThrow(
        /Cannot directly change the status of an occupied bed/,
      );
    });
  });
});


describe('ward and bed update bodies', async () => {
  const { updateWardBody, updateBedBody } = await import('./beds.schemas.ts');

  it('leave out what the update does not mention, so saved values stay', () => {
    // Changing only the gender must not clear the floor or description.
    expect(updateWardBody.parse({ gender: 'FEMALE' })).toEqual({ gender: 'FEMALE' });
    expect(updateBedBody.parse({ isActive: false })).toEqual({ isActive: false });
  });

  it('clear a value only when it is sent empty', () => {
    expect(updateWardBody.parse({ floor: '' })).toEqual({ floor: null });
    expect(updateBedBody.parse({ notes: null })).toEqual({ notes: null });
  });
});
