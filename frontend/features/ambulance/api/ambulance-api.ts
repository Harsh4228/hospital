import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { AmbulanceBoard, AmbulanceCrew, AmbulanceTrip, AmbulanceVehicle, CrewRole, FleetQuery, TripType, TripsQuery, VehicleType } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface TripBody {
  tripType: TripType;
  callerName: string;
  callerPhone: string;
  pickupAddress: string;
  dropToHospital: boolean;
  dropAddress: string | null;
  patientId: string | null;
  patientName: string | null;
  serviceId: string | null;
  chargeMinor: number | null;
  note: string | null;
}

export interface VehicleBody {
  registrationNo: string;
  vehicleType: VehicleType;
  fitnessExpiresOn: string | null;
  insuranceExpiresOn: string | null;
  note: string | null;
}

export interface CrewBody {
  staffId: string | null;
  fullName: string | null;
  phone: string;
  role: CrewRole;
}

export interface DispatchBody {
  vehicleId: string;
  driverId: string;
  attendantId: string | null;
  odometerStartKm: number | null;
}

const post = (id: string, action: string, body: object) => apiRequest<{ data: AmbulanceTrip }>(`/ambulance/trips/${id}/${action}`, { method: "POST", body }).then(unwrap);

export const ambulanceApi = {
  board: () => apiRequest<{ data: AmbulanceBoard }>("/ambulance/board").then(unwrap),

  listVehicles: (query: FleetQuery) => apiRequest<Page<AmbulanceVehicle>>("/ambulance/vehicles", { query: { ...query } }),
  createVehicle: (body: VehicleBody, idempotencyKey?: string) => apiRequest<{ data: AmbulanceVehicle }>("/ambulance/vehicles", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateVehicle: (id: string, body: VehicleBody & { version: number; status: "AVAILABLE" | "MAINTENANCE"; isActive: boolean }) =>
    apiRequest<{ data: AmbulanceVehicle }>(`/ambulance/vehicles/${id}`, { method: "PATCH", body }).then(unwrap),

  listCrew: (query: FleetQuery) => apiRequest<Page<AmbulanceCrew>>("/ambulance/crew", { query: { ...query } }),
  createCrew: (body: CrewBody, idempotencyKey?: string) => apiRequest<{ data: AmbulanceCrew }>("/ambulance/crew", { method: "POST", body, idempotencyKey }).then(unwrap),

  listTrips: (query: TripsQuery) => apiRequest<Page<AmbulanceTrip>>("/ambulance/trips", { query: { ...query } }),
  getTrip: (id: string) => apiRequest<{ data: AmbulanceTrip }>(`/ambulance/trips/${id}`).then(unwrap),
  createTrip: (body: TripBody, idempotencyKey?: string) => apiRequest<{ data: AmbulanceTrip }>("/ambulance/trips", { method: "POST", body, idempotencyKey }).then(unwrap),
  dispatch: (id: string, version: number, body: DispatchBody) => post(id, "dispatch", { version, ...body }),
  pickup: (id: string, version: number) => post(id, "pickup", { version }),
  complete: (id: string, version: number, odometerEndKm: number) => post(id, "complete", { version, odometerEndKm }),
  cancel: (id: string, version: number, reason: string) => post(id, "cancel", { version, reason }),
  updateLocation: (id: string, version: number, location: string) => post(id, "location", { version, location }),
};
