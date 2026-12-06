// Response types of the ambulance module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export const VEHICLE_TYPES = ["BLS", "ALS", "TRANSPORT"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = { BLS: "Basic life support", ALS: "Advanced life support", TRANSPORT: "Patient transport" };

export type VehicleStatus = "AVAILABLE" | "ON_TRIP" | "MAINTENANCE";
export const VEHICLE_STATUS: Record<VehicleStatus, { label: string; tone: Tone }> = {
  AVAILABLE: { label: "Available", tone: "success" },
  ON_TRIP: { label: "On a trip", tone: "info" },
  MAINTENANCE: { label: "Maintenance", tone: "warning" },
};

export const CREW_ROLES = ["DRIVER", "PARAMEDIC", "NURSE", "OTHER"] as const;
export type CrewRole = (typeof CREW_ROLES)[number];
export const CREW_ROLE_LABELS: Record<CrewRole, string> = { DRIVER: "Driver", PARAMEDIC: "Paramedic", NURSE: "Nurse", OTHER: "Other" };

export const TRIP_TYPES = ["EMERGENCY_PICKUP", "INTER_FACILITY", "DISCHARGE_DROP"] as const;
export type TripType = (typeof TRIP_TYPES)[number];
export const TRIP_TYPE_LABELS: Record<TripType, string> = { EMERGENCY_PICKUP: "Emergency pickup", INTER_FACILITY: "Inter-facility transfer", DISCHARGE_DROP: "Discharge drop" };

export const TRIP_STATUSES = ["REQUESTED", "DISPATCHED", "PATIENT_PICKED", "COMPLETED", "CANCELLED"] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];
export const TRIP_STATUS: Record<TripStatus, { label: string; tone: Tone }> = {
  REQUESTED: { label: "Requested", tone: "warning" },
  DISPATCHED: { label: "Dispatched", tone: "info" },
  PATIENT_PICKED: { label: "Patient on board", tone: "primary" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export interface AmbulanceVehicle {
  id: string;
  registrationNo: string;
  vehicleType: VehicleType;
  status: VehicleStatus;
  fitnessExpiresOn: string | null;
  insuranceExpiresOn: string | null;
  odometerKm: number | null;
  note: string | null;
  isActive: boolean;
  version: number;
}

export interface AmbulanceCrew {
  id: string;
  staffId: string | null;
  fullName: string;
  phone: string;
  role: CrewRole;
  isActive: boolean;
  version: number;
}

export interface AmbulanceCrewRef {
  id: string;
  fullName: string;
  phone: string;
}

export interface AmbulanceTrip {
  id: string;
  tripNumber: string;
  tripType: TripType;
  status: TripStatus;
  callerName: string;
  callerPhone: string;
  pickupAddress: string;
  dropToHospital: boolean;
  dropAddress: string | null;
  patient: { id: string; mrn: string; fullName: string } | null;
  patientName: string | null;
  serviceId: string | null;
  chargeMinor: number;
  vehicle: { id: string; registrationNo: string; vehicleType: VehicleType } | null;
  driver: AmbulanceCrewRef | null;
  attendant: AmbulanceCrewRef | null;
  requestedAt: string;
  dispatchedAt: string | null;
  pickedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  odometerStartKm: number | null;
  odometerEndKm: number | null;
  distanceKm: number | null;
  lastKnownLocation: string | null;
  locationUpdatedAt: string | null;
  note: string | null;
  version: number;
}

export interface AmbulanceBoard {
  vehicles: AmbulanceVehicle[];
  counts: { available: number; onTrip: number; maintenance: number };
  activeTrips: AmbulanceTrip[];
}

export interface TripsQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: TripStatus;
  active?: boolean;
  patientId?: string;
  sort?: string;
}

export interface FleetQuery {
  page: number;
  pageSize: number;
  search?: string;
  isActive?: boolean;
  sort?: string;
}
