import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { AmbulanceCrew, AmbulanceVehicle } from '../../database/generated/client.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import { ambulanceRepository as repo, type TripWithCrew } from './ambulance.repository.ts';
import type {
  CreateCrewInput,
  CreateTripInput,
  CreateVehicleInput,
  DispatchInput,
  ListCrewQuery,
  ListTripsQuery,
  ListVehiclesQuery,
  TripStatus,
  UpdateCrewInput,
  UpdateVehicleInput,
} from './ambulance.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const dayDate = (day: string | null) => (day ? new Date(`${day}T00:00:00Z`) : null);
const isoDay = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

const STATUS_WORDS: Record<TripStatus, string> = {
  REQUESTED: 'requested',
  DISPATCHED: 'dispatched',
  PATIENT_PICKED: 'patient picked up',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

// ---- Shapes ------------------------------------------------------------------------------------

function toVehicle(v: AmbulanceVehicle) {
  return {
    id: v.id,
    registrationNo: v.registrationNo,
    vehicleType: v.vehicleType,
    status: v.status,
    fitnessExpiresOn: isoDay(v.fitnessExpiresOn),
    insuranceExpiresOn: isoDay(v.insuranceExpiresOn),
    odometerKm: v.odometerKm,
    note: v.note,
    isActive: v.isActive,
    version: v.version,
  };
}

function toCrew(c: AmbulanceCrew) {
  return { id: c.id, staffId: c.staffId, fullName: c.fullName, phone: c.phone, role: c.role, isActive: c.isActive, version: c.version };
}

type PatientRef = { id: string; mrn: string; fullName: string };

function toTrip(t: TripWithCrew, patient: PatientRef | undefined) {
  return {
    id: t.id,
    tripNumber: t.tripNumber,
    tripType: t.tripType,
    status: t.status,
    callerName: t.callerName,
    callerPhone: t.callerPhone,
    pickupAddress: t.pickupAddress,
    dropToHospital: t.dropToHospital,
    dropAddress: t.dropAddress,
    patient: t.patientId ? (patient ?? { id: t.patientId, mrn: '', fullName: t.patientName ?? 'Unknown patient' }) : null,
    patientName: t.patientName,
    serviceId: t.serviceId,
    chargeMinor: t.chargeMinor,
    vehicle: t.vehicle,
    driver: t.driver,
    attendant: t.attendant,
    requestedAt: t.requestedAt,
    dispatchedAt: t.dispatchedAt,
    pickedAt: t.pickedAt,
    completedAt: t.completedAt,
    cancelledAt: t.cancelledAt,
    cancelReason: t.cancelReason,
    odometerStartKm: t.odometerStartKm,
    odometerEndKm: t.odometerEndKm,
    distanceKm: t.odometerStartKm !== null && t.odometerEndKm !== null ? t.odometerEndKm - t.odometerStartKm : null,
    lastKnownLocation: t.lastKnownLocation,
    locationUpdatedAt: t.locationUpdatedAt,
    note: t.note,
    version: t.version,
  };
}

async function presentTrips(ctx: AuthedContext, rows: TripWithCrew[]) {
  const ids = rows.flatMap((r) => (r.patientId ? [r.patientId] : []));
  const patients = ids.length > 0 ? await patientsService.briefs(ctx, ids) : new Map<string, PatientRef>();
  return rows.map((r) => toTrip(r, r.patientId ? patients.get(r.patientId) : undefined));
}

const presentTrip = async (ctx: AuthedContext, row: TripWithCrew) => (await presentTrips(ctx, [row]))[0]!;

async function vehicleOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findVehicle(ctx.user.branchId, id, db);
  if (!row) throw notFound('Vehicle');
  return row;
}

async function crewOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findCrew(ctx.user.branchId, id, db);
  if (!row) throw notFound('Crew member');
  return row;
}

async function tripOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findTrip(ctx.user.branchId, id, db);
  if (!row) throw notFound('Ambulance trip');
  return row;
}

function assertStatus(trip: TripWithCrew, allowed: TripStatus[], doing: string) {
  if (!allowed.includes(trip.status)) {
    throw businessRule('INVALID_TRIP_STATUS', `Trip ${trip.tripNumber} is ${STATUS_WORDS[trip.status]}; it cannot be ${doing}.`, { status: trip.status });
  }
}

// Writes the trip change and its audit row (with the patient when one is linked).
async function auditTrip(ctx: AuthedContext, trip: TripWithCrew, summary: string, to: TripStatus | null, tx: Db) {
  await auditService.record(
    ctx,
    {
      action: 'update',
      entity: 'ambulance_trip',
      entityId: trip.id,
      patientId: trip.patientId ?? undefined,
      summary,
      changes: to ? { status: { from: trip.status, to } } : undefined,
    },
    tx,
  );
}

export const ambulanceService = {
  // ---- Vehicles --------------------------------------------------------------------------------

  async listVehicles(ctx: AuthedContext, query: ListVehiclesQuery) {
    const { rows, total } = await repo.listVehicles(ctx.user.branchId, query);
    return toPage(rows.map(toVehicle), total, query);
  },

  async createVehicle(ctx: AuthedContext, input: CreateVehicleInput) {
    const row = await prisma.$transaction(async (tx) => {
      const same = await repo.findVehicleByRegistration(ctx.user.branchId, input.registrationNo, tx);
      if (same) throw businessRule('DUPLICATE_VEHICLE', `${input.registrationNo} is already in the fleet.`, { vehicleId: same.id });
      const created = await repo.createVehicle(
        {
          ...scope(ctx),
          ...stamp(ctx),
          registrationNo: input.registrationNo,
          vehicleType: input.vehicleType,
          fitnessExpiresOn: dayDate(input.fitnessExpiresOn),
          insuranceExpiresOn: dayDate(input.insuranceExpiresOn),
          note: input.note,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'ambulance_vehicle', entityId: created.id, summary: `Added ambulance ${input.registrationNo} (${input.vehicleType})` }, tx);
      return created;
    });
    return toVehicle(row);
  },

  async updateVehicle(ctx: AuthedContext, id: string, input: UpdateVehicleInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await vehicleOrThrow(ctx, id, tx);
      assertVersion('vehicle', before, input.version);
      // A vehicle out on a trip keeps ON_TRIP until the trip ends.
      const status = before.status === 'ON_TRIP' ? 'ON_TRIP' : input.status;
      if (before.status === 'ON_TRIP' && !input.isActive) throw businessRule('VEHICLE_ON_TRIP', 'This vehicle is out on a trip. Finish the trip first.');
      if (input.registrationNo !== before.registrationNo) {
        const same = await repo.findVehicleByRegistration(ctx.user.branchId, input.registrationNo, tx);
        if (same) throw businessRule('DUPLICATE_VEHICLE', `${input.registrationNo} is already in the fleet.`);
      }
      const after = await repo.updateVehicle(
        id,
        {
          registrationNo: input.registrationNo,
          vehicleType: input.vehicleType,
          status,
          fitnessExpiresOn: dayDate(input.fitnessExpiresOn),
          insuranceExpiresOn: dayDate(input.insuranceExpiresOn),
          note: input.note,
          isActive: input.isActive,
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      const changes = diffChanges(before, after, ['registrationNo', 'vehicleType', 'status', 'fitnessExpiresOn', 'insuranceExpiresOn', 'note', 'isActive'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'ambulance_vehicle', entityId: id, summary: `Updated ambulance ${after.registrationNo}`, changes }, tx);
      return after;
    });
    return toVehicle(row);
  },

  // ---- Crew ------------------------------------------------------------------------------------

  async listCrew(ctx: AuthedContext, query: ListCrewQuery) {
    const { rows, total } = await repo.listCrew(ctx.user.branchId, query);
    return toPage(rows.map(toCrew), total, query);
  },

  async createCrew(ctx: AuthedContext, input: CreateCrewInput) {
    let fullName = input.fullName ?? '';
    if (input.staffId) {
      const names = await staffService.names(ctx, [input.staffId]);
      const name = names.get(input.staffId);
      if (!name) throw businessRule('INVALID_STAFF', 'Choose a staff member of this hospital.');
      fullName = name;
    }
    const row = await prisma.$transaction(async (tx) => {
      if (input.staffId && (await repo.findCrewByStaff(ctx.user.branchId, input.staffId, tx))) {
        throw businessRule('DUPLICATE_CREW', `${fullName} is already on the ambulance crew list.`);
      }
      const created = await repo.createCrew({ ...scope(ctx), ...stamp(ctx), staffId: input.staffId, fullName, phone: input.phone, role: input.role }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'ambulance_crew', entityId: created.id, summary: `Added ${fullName} to the ambulance crew (${input.role.toLowerCase()})` }, tx);
      return created;
    });
    return toCrew(row);
  },

  async updateCrew(ctx: AuthedContext, id: string, input: UpdateCrewInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await crewOrThrow(ctx, id, tx);
      assertVersion('crew member', before, input.version);
      const after = await repo.updateCrew(id, { fullName: input.fullName, phone: input.phone, role: input.role, isActive: input.isActive, updatedBy: ctx.user.id }, input.version, tx);
      // The phone is compared but not written to the audit log.
      const changes = diffChanges(before, after, ['fullName', 'role', 'isActive'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'ambulance_crew', entityId: id, summary: `Updated crew member ${after.fullName}${before.phone !== after.phone ? ' (phone changed)' : ''}`, changes }, tx);
      return after;
    });
    return toCrew(row);
  },

  // ---- Dispatch board --------------------------------------------------------------------------

  async board(ctx: AuthedContext) {
    const [vehicles, trips] = await Promise.all([
      repo.vehicleBoard(ctx.user.branchId),
      repo.listTrips(ctx.user.branchId, { active: true, page: 1, pageSize: 100, search: undefined, status: undefined, patientId: undefined, sort: undefined }, null),
    ]);
    const count = (s: AmbulanceVehicle['status']) => vehicles.filter((v) => v.status === s).length;
    return {
      vehicles: vehicles.map(toVehicle),
      counts: { available: count('AVAILABLE'), onTrip: count('ON_TRIP'), maintenance: count('MAINTENANCE') },
      activeTrips: await presentTrips(ctx, trips.rows),
    };
  },

  // ---- Trips -----------------------------------------------------------------------------------

  async listTrips(ctx: AuthedContext, query: ListTripsQuery) {
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { rows, total } = await repo.listTrips(ctx.user.branchId, query, matches ? matches.data.map((p) => p.id) : null);
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'ambulance_trip', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed ambulance trips of a patient' });
    }
    return toPage(await presentTrips(ctx, rows), total, query);
  },

  async getTrip(ctx: AuthedContext, id: string) {
    const row = await tripOrThrow(ctx, id);
    const trip = await presentTrip(ctx, row);
    if (row.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'ambulance_trip', entityId: id, patientId: row.patientId, summary: `Viewed ambulance trip ${row.tripNumber}` });
    }
    return trip;
  },

  async createTrip(ctx: AuthedContext, input: CreateTripInput) {
    const patient = input.patientId ? await patientsService.brief(ctx, input.patientId) : null;
    if (!patient && !input.patientName && input.tripType !== 'EMERGENCY_PICKUP') {
      throw businessRule('PATIENT_REQUIRED', 'Choose the patient, or enter their name.');
    }
    const row = await prisma.$transaction(async (tx) => {
      let chargeMinor = input.chargeMinor ?? 0;
      if (input.serviceId) {
        const service = (await settingsService.pricedServices(ctx, [input.serviceId], tx)).get(input.serviceId);
        if (!service || !service.isActive) throw businessRule('INVALID_SERVICE', 'Choose an active ambulance tariff.');
        chargeMinor = service.priceMinor;
      }
      const tripNumber = await settingsService.nextId(ctx, 'ambulance_trip', tx);
      const created = await repo.createTrip(
        {
          ...scope(ctx),
          ...stamp(ctx),
          tripNumber,
          tripType: input.tripType,
          callerName: input.callerName,
          callerPhone: input.callerPhone,
          pickupAddress: input.pickupAddress,
          dropToHospital: input.dropToHospital,
          dropAddress: input.dropToHospital ? null : input.dropAddress,
          patientId: patient?.id ?? null,
          patientName: patient?.fullName ?? input.patientName,
          serviceId: input.serviceId,
          chargeMinor,
          requestedAt: new Date(),
          note: input.note,
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'ambulance_trip',
          entityId: created.id,
          patientId: patient?.id,
          summary: `Booked ambulance trip ${tripNumber} (${input.tripType.toLowerCase().replace(/_/g, ' ')})${patient ? ` for ${patient.fullName} (${patient.mrn})` : ''}`,
        },
        tx,
      );
      return created;
    });
    return presentTrip(ctx, row);
  },

  // Assigns a vehicle and crew. The vehicle is claimed with a conditional update, so two
  // dispatchers cannot send the same ambulance on two trips.
  async dispatch(ctx: AuthedContext, id: string, input: DispatchInput) {
    if (input.attendantId && input.attendantId === input.driverId) throw businessRule('SAME_CREW', 'The driver and the attendant must be different people.');
    const row = await prisma.$transaction(async (tx) => {
      const trip = await tripOrThrow(ctx, id, tx);
      assertVersion('ambulance trip', trip, input.version);
      assertStatus(trip, ['REQUESTED'], 'dispatched');
      const vehicle = await vehicleOrThrow(ctx, input.vehicleId, tx);
      if (!vehicle.isActive || vehicle.status !== 'AVAILABLE') {
        throw businessRule('VEHICLE_NOT_AVAILABLE', `${vehicle.registrationNo} is not available (${vehicle.status.toLowerCase().replace('_', ' ')}).`);
      }
      const crewIds = [input.driverId, ...(input.attendantId ? [input.attendantId] : [])];
      for (const crewId of crewIds) {
        const member = await crewOrThrow(ctx, crewId, tx);
        if (!member.isActive) throw businessRule('CREW_INACTIVE', `${member.fullName} is no longer on the crew list.`);
      }
      const busy = await repo.crewBusy(crewIds, id, tx);
      if (busy) throw businessRule('CREW_ON_TRIP', `The crew chosen is already out on trip ${busy.tripNumber}.`);
      const claimed = await repo.moveVehicle(vehicle.id, 'AVAILABLE', { status: 'ON_TRIP', updatedBy: ctx.user.id }, tx);
      if (claimed === 0) throw businessRule('VEHICLE_NOT_AVAILABLE', `${vehicle.registrationNo} was just dispatched by someone else.`);
      const after = await repo.updateTrip(
        id,
        {
          status: 'DISPATCHED',
          vehicleId: vehicle.id,
          driverId: input.driverId,
          attendantId: input.attendantId,
          odometerStartKm: input.odometerStartKm ?? vehicle.odometerKm,
          dispatchedAt: new Date(),
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      await auditTrip(ctx, trip, `Dispatched ${vehicle.registrationNo} on trip ${trip.tripNumber}`, 'DISPATCHED', tx);
      return after;
    });
    return presentTrip(ctx, row);
  },

  async pickup(ctx: AuthedContext, id: string, version: number) {
    const row = await prisma.$transaction(async (tx) => {
      const trip = await tripOrThrow(ctx, id, tx);
      assertVersion('ambulance trip', trip, version);
      assertStatus(trip, ['DISPATCHED'], 'marked as patient picked up');
      const after = await repo.updateTrip(id, { status: 'PATIENT_PICKED', pickedAt: new Date(), updatedBy: ctx.user.id }, version, tx);
      await auditTrip(ctx, trip, `Patient picked up on trip ${trip.tripNumber}`, 'PATIENT_PICKED', tx);
      return after;
    });
    return presentTrip(ctx, row);
  },

  // Ends the trip, frees the vehicle with its new odometer reading, and, when a patient is
  // linked and there is a charge, tells billing (AmbulanceTripCompleted).
  async complete(ctx: AuthedContext, id: string, version: number, odometerEndKm: number) {
    const row = await prisma.$transaction(async (tx) => {
      const trip = await tripOrThrow(ctx, id, tx);
      assertVersion('ambulance trip', trip, version);
      assertStatus(trip, ['DISPATCHED', 'PATIENT_PICKED'], 'completed');
      if (trip.odometerStartKm !== null && odometerEndKm < trip.odometerStartKm) {
        throw businessRule('INVALID_ODOMETER', `The end reading is below the start reading (${trip.odometerStartKm} km).`);
      }
      const now = new Date();
      const after = await repo.updateTrip(id, { status: 'COMPLETED', completedAt: now, pickedAt: trip.pickedAt ?? now, odometerEndKm, updatedBy: ctx.user.id }, version, tx);
      if (trip.vehicleId) await repo.moveVehicle(trip.vehicleId, 'ON_TRIP', { status: 'AVAILABLE', odometerKm: odometerEndKm, updatedBy: ctx.user.id }, tx);
      if (trip.patientId && trip.chargeMinor > 0) {
        await publish(
          ctx,
          {
            name: 'AmbulanceTripCompleted',
            tripId: trip.id,
            tripNumber: trip.tripNumber,
            tripType: trip.tripType,
            patientId: trip.patientId,
            serviceId: trip.serviceId,
            chargeMinor: trip.chargeMinor,
            branchId: ctx.user.branchId,
            hospitalId: ctx.user.hospitalId,
          },
          tx,
        );
      }
      await auditTrip(ctx, trip, `Completed trip ${trip.tripNumber}`, 'COMPLETED', tx);
      return after;
    });
    return presentTrip(ctx, row);
  },

  async cancel(ctx: AuthedContext, id: string, version: number, reason: string) {
    const row = await prisma.$transaction(async (tx) => {
      const trip = await tripOrThrow(ctx, id, tx);
      assertVersion('ambulance trip', trip, version);
      assertStatus(trip, ['REQUESTED', 'DISPATCHED', 'PATIENT_PICKED'], 'cancelled');
      const after = await repo.updateTrip(id, { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason, updatedBy: ctx.user.id }, version, tx);
      if (trip.vehicleId && trip.status !== 'REQUESTED') await repo.moveVehicle(trip.vehicleId, 'ON_TRIP', { status: 'AVAILABLE', updatedBy: ctx.user.id }, tx);
      await auditTrip(ctx, trip, `Cancelled trip ${trip.tripNumber}: ${reason}`, 'CANCELLED', tx);
      return after;
    });
    return presentTrip(ctx, row);
  },

  // The dispatcher types where the crew says they are (no live GPS).
  async updateLocation(ctx: AuthedContext, id: string, version: number, location: string) {
    const row = await prisma.$transaction(async (tx) => {
      const trip = await tripOrThrow(ctx, id, tx);
      assertVersion('ambulance trip', trip, version);
      assertStatus(trip, ['DISPATCHED', 'PATIENT_PICKED'], 'tracked');
      const after = await repo.updateTrip(id, { lastKnownLocation: location, locationUpdatedAt: new Date(), updatedBy: ctx.user.id }, version, tx);
      await auditTrip(ctx, trip, `Updated location of trip ${trip.tripNumber}`, null, tx);
      return after;
    });
    return presentTrip(ctx, row);
  },
};
