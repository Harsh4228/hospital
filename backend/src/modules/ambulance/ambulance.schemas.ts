import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';
import { phoneSchema } from '../../common/phone.ts';

export const VEHICLE_TYPES = ['BLS', 'ALS', 'TRANSPORT'] as const;
export const VEHICLE_STATUSES = ['AVAILABLE', 'ON_TRIP', 'MAINTENANCE'] as const;
export const CREW_ROLES = ['DRIVER', 'PARAMEDIC', 'NURSE', 'OTHER'] as const;
export const TRIP_TYPES = ['EMERGENCY_PICKUP', 'INTER_FACILITY', 'DISCHARGE_DROP'] as const;
export const TRIP_STATUSES = ['REQUESTED', 'DISPATCHED', 'PATIENT_PICKED', 'COMPLETED', 'CANCELLED'] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];
export const ACTIVE_TRIP_STATUSES = ['REQUESTED', 'DISPATCHED', 'PATIENT_PICKED'] as const satisfies readonly TripStatus[];

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const isoDay = z.iso.date({ error: 'Enter a date as YYYY-MM-DD' });
const optionalDay = isoDay.nullish().transform((v) => v ?? null);
const km = z.coerce.number().int().min(0).max(9_999_999);

export const idParams = z.object({ id: z.uuid() });

// ---- Vehicles ----------------------------------------------------------------------------------

export const listVehiclesQuery = paginationQuery.extend({
  status: z.enum(VEHICLE_STATUSES).optional(),
  isActive: booleanQuery,
  sort: sortQuery(['registrationNo', 'vehicleType', 'status']),
});

const vehicleFields = {
  registrationNo: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^[A-Z0-9]{6,12}$/, 'Enter the registration number, e.g. KA01AB1234')),
  vehicleType: z.enum(VEHICLE_TYPES),
  fitnessExpiresOn: optionalDay,
  insuranceExpiresOn: optionalDay,
  note: optionalText(300),
};

export const createVehicleBody = z.object(vehicleFields);

export const updateVehicleBody = z.object({
  version,
  ...vehicleFields,
  // ON_TRIP is set and cleared by trips only.
  status: z.enum(['AVAILABLE', 'MAINTENANCE']),
  isActive: z.boolean(),
});

// ---- Crew --------------------------------------------------------------------------------------

export const listCrewQuery = paginationQuery.extend({
  role: z.enum(CREW_ROLES).optional(),
  isActive: booleanQuery,
  sort: sortQuery(['fullName', 'role']),
});

// A staff member (name taken from the staff record) or a name and phone.
export const createCrewBody = z
  .object({
    staffId: z.uuid().nullish().transform((v) => v ?? null),
    fullName: optionalText(120),
    phone: phoneSchema,
    role: z.enum(CREW_ROLES).default('DRIVER'),
  })
  .refine((b) => b.staffId || (b.fullName && b.fullName.length >= 2), { path: ['fullName'], message: 'Enter the name, or choose a staff member' });

export const updateCrewBody = z.object({
  version,
  fullName: z.string().trim().min(2, 'Enter the name').max(120),
  phone: phoneSchema,
  role: z.enum(CREW_ROLES),
  isActive: z.boolean(),
});

// ---- Trips -------------------------------------------------------------------------------------

export const listTripsQuery = paginationQuery.extend({
  status: z.enum(TRIP_STATUSES).optional(),
  // Requested, dispatched or patient picked: the dispatch board.
  active: booleanQuery,
  patientId: z.uuid().optional(),
  sort: sortQuery(['requestedAt', 'tripNumber']),
});

export const createTripBody = z
  .object({
    tripType: z.enum(TRIP_TYPES),
    callerName: z.string().trim().min(2, 'Enter the caller’s name').max(120),
    callerPhone: phoneSchema,
    pickupAddress: z.string().trim().min(3, 'Enter the pickup address').max(500),
    dropToHospital: z.boolean().default(true),
    dropAddress: optionalText(500),
    patientId: z.uuid().nullish().transform((v) => v ?? null),
    patientName: optionalText(120),
    // A settings service (ambulance tariff) to price the trip, or a charge entered by hand.
    serviceId: z.uuid().nullish().transform((v) => v ?? null),
    chargeMinor: z.coerce.number().int().min(0).max(100_000_000).nullish().transform((v) => v ?? null),
    note: optionalText(500),
  })
  .refine((b) => b.dropToHospital || !!b.dropAddress, { path: ['dropAddress'], message: 'Enter where to drop the patient' });

export const dispatchBody = z.object({
  version,
  vehicleId: z.uuid(),
  driverId: z.uuid(),
  attendantId: z.uuid().nullish().transform((v) => v ?? null),
  odometerStartKm: km.nullish().transform((v) => v ?? null),
});

export const pickupBody = z.object({ version });

export const completeBody = z.object({ version, odometerEndKm: km });

export const cancelTripBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

export const locationBody = z.object({ version, location: z.string().trim().min(2, 'Enter where the ambulance is').max(300) });

export type ListVehiclesQuery = z.infer<typeof listVehiclesQuery>;
export type CreateVehicleInput = z.infer<typeof createVehicleBody>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleBody>;
export type ListCrewQuery = z.infer<typeof listCrewQuery>;
export type CreateCrewInput = z.infer<typeof createCrewBody>;
export type UpdateCrewInput = z.infer<typeof updateCrewBody>;
export type ListTripsQuery = z.infer<typeof listTripsQuery>;
export type CreateTripInput = z.infer<typeof createTripBody>;
export type DispatchInput = z.infer<typeof dispatchBody>;
