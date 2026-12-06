import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import type { CrewBody, DispatchBody, TripBody, VehicleBody } from "../api/ambulance-api";
import { CREW_ROLES, TRIP_TYPES, VEHICLE_TYPES } from "../types";

// Same rule as the API (backend/src/common/phone.ts): a mobile, or a landline with its STD code.
const isPhone = (v: string) => {
  let d = v.replace(/[\s\-().]/g, "");
  if (d.startsWith("+91")) d = d.slice(3);
  else if (d.startsWith("0091")) d = d.slice(4);
  return /^[6-9]\d{9}$/.test(d) || /^0[1-9]\d{9}$/.test(d);
};

const phone = z
  .string()
  .trim()
  .refine(isPhone, "Enter a 10-digit mobile number, or a landline with its STD code")
  .transform((v) => v.replace(/[\s-]/g, ""));

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const optionalDay = z
  .string()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter the date")
  .transform((v) => v || null);

const kmField = z.string().trim().regex(/^\d+$/, "Enter the reading in km").transform(Number);

// ---- Trip booking ------------------------------------------------------------------------------

export const tripSchema = z
  .object({
    tripType: z.enum(TRIP_TYPES),
    callerName: z.string().trim().min(2, "Enter the caller's name").max(120),
    callerPhone: phone,
    pickupAddress: z.string().trim().min(3, "Enter the pickup address").max(500),
    dropTo: z.enum(["HOSPITAL", "ADDRESS"]),
    dropAddress: optional(500),
    patientName: optional(120),
    // Rupees as typed, e.g. "1500" or "1500.50"; sent in paise.
    charge: z
      .string()
      .trim()
      .refine((v) => v === "" || parseMoneyToMinor(v) !== null, "Enter an amount, e.g. 1500")
      .transform((v) => (v === "" ? null : parseMoneyToMinor(v))),
    note: optional(500),
  })
  .refine((v) => v.dropTo === "HOSPITAL" || !!v.dropAddress, { path: ["dropAddress"], message: "Enter where to drop the patient" });

export type TripFormInput = z.input<typeof tripSchema>;
export type TripFormValues = z.output<typeof tripSchema>;

export const tripToBody = (v: TripFormValues, patientId: string | null): TripBody => ({
  tripType: v.tripType,
  callerName: v.callerName,
  callerPhone: v.callerPhone,
  pickupAddress: v.pickupAddress,
  dropToHospital: v.dropTo === "HOSPITAL",
  dropAddress: v.dropTo === "HOSPITAL" ? null : v.dropAddress,
  patientId,
  patientName: patientId ? null : v.patientName,
  serviceId: null,
  chargeMinor: v.charge,
  note: v.note,
});

// ---- Dispatch, complete, cancel, location ------------------------------------------------------

export const dispatchSchema = z.object({
  vehicleId: z.string().min(1, "Choose the ambulance"),
  driverId: z.string().min(1, "Choose the driver"),
  attendantId: z.string().transform((v) => v || null),
  odometerStartKm: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+$/.test(v), "Enter the reading in km")
    .transform((v) => (v === "" ? null : Number(v))),
});

export type DispatchFormInput = z.input<typeof dispatchSchema>;
export type DispatchFormValues = z.output<typeof dispatchSchema>;
export const dispatchToBody = (v: DispatchFormValues): DispatchBody => v;

export const completeSchema = z.object({ odometerEndKm: kmField });
export const reasonSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });
export const locationSchema = z.object({ location: z.string().trim().min(2, "Enter where the ambulance is").max(300) });

// ---- Fleet -------------------------------------------------------------------------------------

export const vehicleSchema = z.object({
  registrationNo: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/[\s-]/g, ""))
    .pipe(z.string().regex(/^[A-Z0-9]{6,12}$/, "Enter the registration number, e.g. KA01AB1234")),
  vehicleType: z.enum(VEHICLE_TYPES),
  fitnessExpiresOn: optionalDay,
  insuranceExpiresOn: optionalDay,
  note: optional(300),
});

export type VehicleFormInput = z.input<typeof vehicleSchema>;
export type VehicleFormValues = z.output<typeof vehicleSchema>;
export const vehicleToBody = (v: VehicleFormValues): VehicleBody => v;

export const crewSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the name").max(120),
  phone,
  role: z.enum(CREW_ROLES),
});

export type CrewFormInput = z.input<typeof crewSchema>;
export type CrewFormValues = z.output<typeof crewSchema>;
export const crewToBody = (v: CrewFormValues): CrewBody => ({ staffId: null, ...v });
