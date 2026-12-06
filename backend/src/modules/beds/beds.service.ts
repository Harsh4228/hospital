import { auditService } from '../../audit/index.ts';
import { businessRule, conflict, notFound } from '../../common/errors.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { BedStatus, BedType, WardGender } from '../../database/generated/client.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { bedsRepository as repo } from './beds.repository.ts';
import { countRoomCharges } from './room-charges.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

const GENDER_WORD: Record<WardGender, string> = { MALE: 'male', FEMALE: 'female' };

// A ward kept for one gender takes only patients of that gender. A patient whose gender is
// OTHER or not known yet (an unidentified emergency arrival) is not held back: the desk decides.
async function assertWardSuits(ctx: AuthedContext, bedId: string, patientId: string, tx: Db) {
  const bed = await repo.findBedById(ctx.user.branchId, bedId, tx);
  const wardGender = bed?.room.ward.gender;
  if (!bed || !wardGender) return;
  const patient = await patientsService.brief(ctx, patientId, tx);
  if ((patient.gender === 'MALE' || patient.gender === 'FEMALE') && patient.gender !== wardGender) {
    throw businessRule(
      'WARD_GENDER',
      `${bed.room.ward.name} is for ${GENDER_WORD[wardGender]} patients only. Choose a bed in another ward.`,
    );
  }
}

export const bedsService = {
  // ---- For reports (read-only aggregates) ----

  // Active beds now, counted by ward and status.
  async occupancyCounts(ctx: AuthedContext) {
    const rows = await repo.countByWardAndStatus(ctx.user.branchId);
    return rows.map((r) => ({ wardId: r.wardId, wardName: r.wardName, status: r.status as BedStatus, count: Number(r.count) }));
  },

  // ---- Beds & Bed Board -----------------------------------------------------

  async listBeds(
    ctx: AuthedContext,
    filter: { wardId?: string; bedType?: BedType; status?: BedStatus; search?: string },
  ) {
    const beds = await repo.listBeds(ctx.user.branchId, filter);

    // Collect patient IDs from active assignments
    const patientIds = beds
      .map((b) => b.assignments[0]?.patientId)
      .filter((id): id is string => Boolean(id));

    const patientMap = new Map<string, { id: string; uhid: string; name: string }>();
    if (patientIds.length > 0) {
      const briefs = await patientsService.briefs(ctx, patientIds);
      for (const [id, p] of briefs.entries()) {
        patientMap.set(id, {
          id: p.id,
          uhid: p.mrn,
          name: p.fullName,
        });
      }
    }

    return {
      data: beds.map((b) => {
        const activeAssignment = b.assignments[0];
        let occupant:
          | {
              admissionId: string;
              patientId: string;
              patientName: string;
              uhid: string;
              gender?: string;
              age?: string;
              admittedAt: string;
            }
          | undefined;

        if (activeAssignment) {
          const patient = patientMap.get(activeAssignment.patientId);
          occupant = {
            admissionId: activeAssignment.admissionId,
            patientId: activeAssignment.patientId,
            patientName: patient?.name ?? 'Unknown Patient',
            uhid: patient?.uhid ?? '',
            admittedAt: activeAssignment.from.toISOString(),
          };
        }

        return {
          id: b.id,
          code: b.code,
          bedType: b.bedType,
          status: b.status,
          notes: b.notes,
          wardId: b.room.wardId,
          wardName: b.room.ward.name,
          wardGender: b.room.ward.gender ?? null,
          roomId: b.roomId,
          roomName: b.room.name,
          isActive: b.isActive,
          occupant,
        };
      }),
    };
  },

  async getBed(ctx: AuthedContext, id: string) {
    const bed = await repo.findBedById(ctx.user.branchId, id);
    if (!bed) throw notFound('Bed');

    const activeAssignment = bed.assignments[0];
    let assignmentDetail:
      | {
          id: string;
          bedId: string;
          admissionId: string;
          patientId: string;
          patientName: string;
          uhid: string;
          from: string;
          to: string | null;
          notes: string | null;
        }
      | undefined;

    if (activeAssignment) {
      const patient = await patientsService.brief(ctx, activeAssignment.patientId).catch(() => null);
      assignmentDetail = {
        id: activeAssignment.id,
        bedId: activeAssignment.bedId,
        admissionId: activeAssignment.admissionId,
        patientId: activeAssignment.patientId,
        patientName: patient?.fullName ?? 'Unknown Patient',
        uhid: patient?.mrn ?? '',
        from: activeAssignment.from.toISOString(),
        to: activeAssignment.to ? activeAssignment.to.toISOString() : null,
        notes: activeAssignment.notes,
      };
    }

    await auditService.record(ctx, {
      action: 'read',
      entity: 'bed',
      entityId: bed.id,
      patientId: activeAssignment?.patientId,
      summary: `Viewed bed ${bed.code}`,
    });

    return {
      data: {
        id: bed.id,
        code: bed.code,
        bedType: bed.bedType,
        status: bed.status,
        notes: bed.notes,
        wardId: bed.room.wardId,
        wardName: bed.room.ward.name,
        wardGender: bed.room.ward.gender ?? null,
        roomId: bed.roomId,
        roomName: bed.room.name,
        isActive: bed.isActive,
        version: bed.version,
        activeAssignment: assignmentDetail,
      },
    };
  },

  async bedsBriefs(branchId: string, ids: string[]) {
    const beds = await repo.findBedsByIds(branchId, ids);
    return new Map(
      beds.map((b) => [
        b.id,
        {
          id: b.id,
          code: b.code,
          bedType: b.bedType,
          status: b.status,
          roomId: b.roomId,
          roomName: b.room.name,
          wardId: b.room.wardId,
          wardName: b.room.ward.name,
          wardGender: b.room.ward.gender ?? null,
        },
      ]),
    );
  },

  async updateStatus(
    ctx: AuthedContext,
    id: string,
    input: { status: 'FREE' | 'RESERVED' | 'CLEANING'; notes?: string | null },
  ) {
    const bed = await repo.findBedById(ctx.user.branchId, id);
    if (!bed) throw notFound('Bed');

    if (bed.status === 'OCCUPIED') {
      throw businessRule(
        'BED_OCCUPIED',
        'Cannot directly change the status of an occupied bed. Release or transfer the patient via IPD.',
      );
    }

    // Only from the status the user saw: if IPD took the bed meanwhile, nothing changes.
    const changed = await repo.conditionalUpdateBedStatus(ctx.user.branchId, id, bed.status, input.status, prisma, input.notes);
    if (changed === 0) {
      throw conflict('This bed changed while you were looking at it (it may have just been assigned). Reload the board and try again.');
    }
    const updated = await repo.findBedById(ctx.user.branchId, id);
    if (!updated) throw notFound('Bed');

    await auditService.record(ctx, {
      action: 'update',
      entity: 'bed',
      entityId: bed.id,
      summary: `Updated bed ${bed.code} status from ${bed.status} to ${input.status}`,
      changes: { status: { from: bed.status, to: input.status } },
    });

    return {
      data: {
        id: updated.id,
        code: updated.code,
        bedType: updated.bedType,
        status: updated.status,
        notes: updated.notes,
        wardId: updated.room.wardId,
        wardName: updated.room.ward.name,
        wardGender: updated.room.ward.gender ?? null,
        roomId: updated.roomId,
        roomName: updated.room.name,
        isActive: updated.isActive,
        version: updated.version,
      },
    };
  },

  // ---- For IPD: assign, release, transfer, chargeableDays. Each runs in IPD's transaction. ----

  async assign(
    ctx: AuthedContext,
    input: {
      bedId: string;
      admissionId: string;
      patientId: string;
      assignedAt?: Date;
      notes?: string | null;
    },
    tx: Db = prisma,
  ) {
    const assignedAt = input.assignedAt ?? new Date();
    await assertWardSuits(ctx, input.bedId, input.patientId, tx);

    // Conditional atomic update: only a FREE, active bed of this branch becomes OCCUPIED.
    const updatedCount = await repo.conditionalUpdateBedStatus(ctx.user.branchId, input.bedId, 'FREE', 'OCCUPIED', tx);
    if (updatedCount === 0) {
      throw conflict('This bed is no longer free (another desk may have just taken it). Choose another bed.');
    }

    const assignment = await repo.createAssignment(
      {
        ...scope(ctx),
        ...stamp(ctx),
        bed: { connect: { id: input.bedId } },
        admissionId: input.admissionId,
        patientId: input.patientId,
        from: assignedAt,
        notes: input.notes ?? null,
      },
      tx,
    );

    await auditService.record(
      ctx,
      {
        action: 'update',
        entity: 'bed',
        entityId: input.bedId,
        patientId: input.patientId,
        summary: `Assigned bed to admission ${input.admissionId}`,
      },
      tx,
    );

    return assignment;
  },

  // Release sets the bed to CLEANING; staff mark it FREE once it is ready.
  async release(
    ctx: AuthedContext,
    input: {
      bedId: string;
      admissionId: string;
      patientId?: string;
      releasedAt?: Date;
    },
    tx: Db = prisma,
  ) {
    const releasedAt = input.releasedAt ?? new Date();

    const closed = await repo.closeActiveAssignment(input.bedId, input.admissionId, releasedAt, tx);
    if (closed === 0) throw conflict('This patient is no longer in that bed. Reload and try again.');
    await repo.conditionalUpdateBedStatus(ctx.user.branchId, input.bedId, 'OCCUPIED', 'CLEANING', tx);

    await auditService.record(
      ctx,
      {
        action: 'update',
        entity: 'bed',
        entityId: input.bedId,
        patientId: input.patientId,
        summary: `Released bed from admission ${input.admissionId} (set to cleaning)`,
      },
      tx,
    );
  },

  // Closes the current assignment and opens one on the new bed; refused as a whole if the new bed
  // is not free.
  async transfer(
    ctx: AuthedContext,
    input: {
      fromBedId: string;
      toBedId: string;
      admissionId: string;
      patientId: string;
      transferredAt?: Date;
      notes?: string | null;
    },
    clientTx?: Db,
  ) {
    const run = async (tx: Db) => {
      const now = input.transferredAt ?? new Date();
      await assertWardSuits(ctx, input.toBedId, input.patientId, tx);

      const claimed = await repo.conditionalUpdateBedStatus(ctx.user.branchId, input.toBedId, 'FREE', 'OCCUPIED', tx);
      if (claimed === 0) {
        throw conflict('The new bed is no longer free (another desk may have just taken it). Choose another bed.');
      }

      const closed = await repo.closeActiveAssignment(input.fromBedId, input.admissionId, now, tx);
      if (closed === 0) throw conflict('This patient is no longer in their old bed. Reload and try again.');
      await repo.conditionalUpdateBedStatus(ctx.user.branchId, input.fromBedId, 'OCCUPIED', 'CLEANING', tx);

      const newAssignment = await repo.createAssignment(
        {
          ...scope(ctx),
          ...stamp(ctx),
          bed: { connect: { id: input.toBedId } },
          admissionId: input.admissionId,
          patientId: input.patientId,
          from: now,
          notes: input.notes ?? null,
        },
        tx,
      );

      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'bed',
          entityId: input.toBedId,
          patientId: input.patientId,
          summary: `Transferred patient from bed ${input.fromBedId} to ${input.toBedId}`,
        },
        tx,
      );

      return newAssignment;
    };

    if (clientTx) {
      return run(clientTx);
    }
    return prisma.$transaction(run);
  },

  // Room charges of an admission, from its bed assignments, up to `through` (now, or discharge).
  // Rule (guide 10.5, to confirm with the owner): one day for every midnight, in the hospital's
  // time zone, that the patient spends in a bed, charged for the bed held at that midnight at the
  // tariff in force on the day that ends then. A stay that crosses no midnight is one day.
  async chargeableDays(ctx: AuthedContext, admissionId: string, through: Date = new Date(), tx: Db = prisma) {
    const assignments = await repo.listAssignmentsForAdmission(admissionId, tx);
    if (assignments.length === 0) return { lines: [], totalDays: 0, totalMinor: 0 };
    const [{ timezone }, tariffs] = await Promise.all([
      settingsService.getHospitalSummary(ctx.user.hospitalId),
      repo.listTariffs(ctx.user.branchId, undefined, tx),
    ]);
    return countRoomCharges(assignments, tariffs, timezone, through);
  },

  // ---- Wards, Rooms, & Bed Master -------------------------------------------

  async listWards(ctx: AuthedContext) {
    const wards = await repo.listWards(ctx.user.branchId);

    return {
      data: wards.map((w) => ({
        id: w.id,
        name: w.name,
        code: w.code,
        floor: w.floor,
        description: w.description,
        gender: w.gender ?? null,
        isActive: w.isActive,
        roomCount: w.rooms.length,
        bedCount: w.rooms.reduce((acc: number, r) => acc + (r._count?.beds ?? 0), 0),
        rooms: w.rooms.map((r) => ({
          id: r.id,
          wardId: r.wardId,
          name: r.name,
          code: r.code,
          roomType: r.roomType,
          isActive: r.isActive,
          bedCount: r._count?.beds ?? 0,
        })),
      })),
    };
  },

  async createWard(
    ctx: AuthedContext,
    input: { name: string; code: string; floor?: string | null; description?: string | null; gender?: WardGender | null },
  ) {
    const existing = await repo.findWardByCode(ctx.user.branchId, input.code);
    if (existing) {
      throw conflict(`A ward with code "${input.code}" already exists.`);
    }

    const ward = await repo.createWard({
      ...scope(ctx),
      ...stamp(ctx),
      name: input.name,
      code: input.code,
      floor: input.floor ?? null,
      description: input.description ?? null,
      gender: input.gender ?? null,
    });

    await auditService.record(ctx, {
      action: 'create',
      entity: 'ward',
      entityId: ward.id,
      summary: `Created ward ${ward.name} (${ward.code})`,
    });

    return {
      data: {
        id: ward.id,
        name: ward.name,
        code: ward.code,
        floor: ward.floor,
        description: ward.description,
        gender: ward.gender ?? null,
        isActive: ward.isActive,
        roomCount: 0,
        bedCount: 0,
        rooms: [],
      },
    };
  },

  async updateWard(
    ctx: AuthedContext,
    id: string,
    input: { name?: string; floor?: string | null; description?: string | null; gender?: WardGender | null; isActive?: boolean },
  ) {
    const ward = await repo.findWardById(ctx.user.branchId, id);
    if (!ward) throw notFound('Ward');

    const updated = await repo.updateWard(id, {
      updatedBy: ctx.user.id,
      ...(input.name ? { name: input.name } : {}),
      ...(input.floor !== undefined ? { floor: input.floor } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.gender !== undefined ? { gender: input.gender } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    });

    await auditService.record(ctx, {
      action: 'update',
      entity: 'ward',
      entityId: ward.id,
      summary: `Updated ward ${ward.code}`,
    });

    return {
      data: {
        id: updated.id,
        name: updated.name,
        code: updated.code,
        floor: updated.floor,
        description: updated.description,
        gender: updated.gender ?? null,
        isActive: updated.isActive,
        roomCount: ward.rooms.length,
        bedCount: ward.rooms.reduce((acc: number, r) => acc + (r._count?.beds ?? 0), 0),
        rooms: ward.rooms.map((r) => ({
          id: r.id,
          wardId: r.wardId,
          name: r.name,
          code: r.code,
          roomType: r.roomType,
          isActive: r.isActive,
          bedCount: r._count?.beds ?? 0,
        })),
      },
    };
  },

  async createRoom(
    ctx: AuthedContext,
    input: { wardId: string; name: string; code: string; roomType?: string | null },
  ) {
    const ward = await repo.findWardById(ctx.user.branchId, input.wardId);
    if (!ward) throw notFound('Ward');

    const existing = await repo.findRoomByCode(input.wardId, input.code);
    if (existing) {
      throw conflict(`A room with code "${input.code}" already exists in ward "${ward.name}".`);
    }

    const room = await repo.createRoom({
      ...scope(ctx),
      ...stamp(ctx),
      ward: { connect: { id: input.wardId } },
      name: input.name,
      code: input.code,
      roomType: input.roomType ?? null,
    });

    await auditService.record(ctx, {
      action: 'create',
      entity: 'room',
      entityId: room.id,
      summary: `Created room ${room.name} in ward ${ward.name}`,
    });

    return {
      data: {
        id: room.id,
        wardId: room.wardId,
        name: room.name,
        code: room.code,
        roomType: room.roomType,
        isActive: room.isActive,
        bedCount: 0,
      },
    };
  },

  async createBed(
    ctx: AuthedContext,
    input: { roomId: string; code: string; bedType: BedType; notes?: string | null },
  ) {
    const room = await repo.findRoomById(ctx.user.branchId, input.roomId);
    if (!room) throw notFound('Room');

    const existing = await repo.findBedByCode(ctx.user.branchId, input.code);
    if (existing) {
      throw conflict(`A bed with code "${input.code}" already exists.`);
    }

    const bed = await repo.createBed({
      ...scope(ctx),
      ...stamp(ctx),
      room: { connect: { id: input.roomId } },
      code: input.code,
      bedType: input.bedType,
      notes: input.notes ?? null,
    });

    await auditService.record(ctx, {
      action: 'create',
      entity: 'bed',
      entityId: bed.id,
      summary: `Created bed ${bed.code} (${bed.bedType}) in room ${room.name}`,
    });

    return {
      data: {
        id: bed.id,
        code: bed.code,
        bedType: bed.bedType,
        status: bed.status,
        notes: bed.notes,
        wardId: bed.room.wardId,
        wardName: bed.room.ward.name,
        wardGender: bed.room.ward.gender ?? null,
        roomId: bed.roomId,
        roomName: bed.room.name,
        isActive: bed.isActive,
        version: bed.version,
      },
    };
  },

  async updateBed(
    ctx: AuthedContext,
    id: string,
    input: { code?: string; bedType?: BedType; notes?: string | null; isActive?: boolean },
  ) {
    const bed = await repo.findBedById(ctx.user.branchId, id);
    if (!bed) throw notFound('Bed');
    if (input.isActive === false && bed.status === 'OCCUPIED') {
      throw businessRule('BED_OCCUPIED', 'A patient is in this bed. Transfer or discharge them before taking the bed out of use.');
    }

    if (input.code && input.code !== bed.code) {
      const existing = await repo.findBedByCode(ctx.user.branchId, input.code);
      if (existing) throw conflict(`A bed with code "${input.code}" already exists.`);
    }

    const updated = await repo.updateBed(id, {
      updatedBy: ctx.user.id,
      ...(input.code ? { code: input.code } : {}),
      ...(input.bedType ? { bedType: input.bedType } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    });

    await auditService.record(ctx, {
      action: 'update',
      entity: 'bed',
      entityId: bed.id,
      summary: `Updated bed ${bed.code}`,
    });

    return {
      data: {
        id: updated.id,
        code: updated.code,
        bedType: updated.bedType,
        status: updated.status,
        notes: updated.notes,
        wardId: updated.room.wardId,
        wardName: updated.room.ward.name,
        wardGender: updated.room.ward.gender ?? null,
        roomId: updated.roomId,
        roomName: updated.room.name,
        isActive: updated.isActive,
        version: updated.version,
      },
    };
  },

  // ---- Tariffs --------------------------------------------------------------

  async listTariffs(ctx: AuthedContext, query: { bedType?: BedType }) {
    const tariffs = await repo.listTariffs(ctx.user.branchId, query.bedType);

    return {
      data: tariffs.map((t) => ({
        id: t.id,
        bedType: t.bedType,
        dailyRateMinor: t.dailyRateMinor,
        taxPercent: t.taxPercent,
        effectiveFrom: t.effectiveFrom.toISOString().slice(0, 10),
        effectiveTo: t.effectiveTo ? t.effectiveTo.toISOString().slice(0, 10) : null,
      })),
    };
  },

  async createTariff(
    ctx: AuthedContext,
    input: { bedType: BedType; dailyRateMinor: number; taxPercent: number; effectiveFrom: string },
  ) {
    const effectiveFromDate = new Date(`${input.effectiveFrom}T00:00:00Z`);

    // Close any previous open tariff for this bed type
    await repo.closePreviousTariffs(
      ctx.user.branchId,
      input.bedType,
      effectiveFromDate,
    );

    const tariff = await repo.createTariff({
      ...scope(ctx),
      ...stamp(ctx),
      bedType: input.bedType,
      dailyRateMinor: input.dailyRateMinor,
      taxPercent: input.taxPercent,
      effectiveFrom: effectiveFromDate,
    });

    await auditService.record(ctx, {
      action: 'create',
      entity: 'tariff',
      entityId: tariff.id,
      summary: `Created tariff for ${tariff.bedType} at ₹${tariff.dailyRateMinor / 100}/day`,
    });

    return {
      data: {
        id: tariff.id,
        bedType: tariff.bedType,
        dailyRateMinor: tariff.dailyRateMinor,
        taxPercent: tariff.taxPercent,
        effectiveFrom: tariff.effectiveFrom.toISOString().slice(0, 10),
        effectiveTo: tariff.effectiveTo ? tariff.effectiveTo.toISOString().slice(0, 10) : null,
      },
    };
  },
};
