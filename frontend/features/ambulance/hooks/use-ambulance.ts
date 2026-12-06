"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { ambulanceApi, type CrewBody, type DispatchBody, type TripBody, type VehicleBody } from "../api/ambulance-api";
import type { AmbulanceTrip, AmbulanceVehicle, FleetQuery, TripsQuery } from "../types";

// The dispatch board stays open all shift.
const LIVE = CACHE.live(POLL.board);

export const ambulanceKeys = {
  all: ["ambulance"] as const,
  board: ["ambulance", "board"] as const,
  vehicles: ["ambulance", "vehicles"] as const,
  vehicleList: (query: FleetQuery) => ["ambulance", "vehicles", query] as const,
  crew: ["ambulance", "crew"] as const,
  crewList: (query: FleetQuery) => ["ambulance", "crew", query] as const,
  trips: ["ambulance", "trips"] as const,
  tripList: (query: TripsQuery) => ["ambulance", "trips", "list", query] as const,
  trip: (id: string) => ["ambulance", "trips", id] as const,
};

export function useAmbulanceBoard() {
  return useQuery({ queryKey: ambulanceKeys.board, queryFn: ambulanceApi.board, ...LIVE });
}

export function useVehicles(query: FleetQuery) {
  return useQuery({ queryKey: ambulanceKeys.vehicleList(query), queryFn: () => ambulanceApi.listVehicles(query), placeholderData: keepPreviousData });
}

export function useCrew(query: FleetQuery) {
  return useQuery({ queryKey: ambulanceKeys.crewList(query), queryFn: () => ambulanceApi.listCrew(query), placeholderData: keepPreviousData });
}

export function useTrips(query: TripsQuery) {
  return useQuery({ queryKey: ambulanceKeys.tripList(query), queryFn: () => ambulanceApi.listTrips(query), placeholderData: keepPreviousData, ...LIVE });
}

export function useTrip(id: string) {
  return useQuery({ queryKey: ambulanceKeys.trip(id), queryFn: () => ambulanceApi.getTrip(id), enabled: id !== "", ...CACHE.record });
}

// A trip change also moves a vehicle, so the board and fleet refresh with it.
function useRefreshTrip() {
  const queryClient = useQueryClient();
  return (trip: AmbulanceTrip) => {
    queryClient.setQueryData(ambulanceKeys.trip(trip.id), trip);
    queryClient.invalidateQueries({ queryKey: ambulanceKeys.trips });
    queryClient.invalidateQueries({ queryKey: ambulanceKeys.board });
    queryClient.invalidateQueries({ queryKey: ambulanceKeys.vehicles });
  };
}

export function useCreateTrip() {
  const idem = useIdempotencyKey();
  const refresh = useRefreshTrip();
  return useMutation({
    mutationFn: (body: TripBody) => ambulanceApi.createTrip(body, idem.keyFor(body)),
    onSuccess: (trip) => {
      idem.reset();
      refresh(trip);
    },
  });
}

export function useDispatchTrip() {
  const refresh = useRefreshTrip();
  return useMutation({ mutationFn: (vars: { trip: AmbulanceTrip; body: DispatchBody }) => ambulanceApi.dispatch(vars.trip.id, vars.trip.version, vars.body), onSuccess: refresh });
}

export function usePickupTrip() {
  const refresh = useRefreshTrip();
  return useMutation({ mutationFn: (trip: AmbulanceTrip) => ambulanceApi.pickup(trip.id, trip.version), onSuccess: refresh });
}

export function useCompleteTrip() {
  const refresh = useRefreshTrip();
  return useMutation({ mutationFn: (vars: { trip: AmbulanceTrip; odometerEndKm: number }) => ambulanceApi.complete(vars.trip.id, vars.trip.version, vars.odometerEndKm), onSuccess: refresh });
}

export function useCancelTrip() {
  const refresh = useRefreshTrip();
  return useMutation({ mutationFn: (vars: { trip: AmbulanceTrip; reason: string }) => ambulanceApi.cancel(vars.trip.id, vars.trip.version, vars.reason), onSuccess: refresh });
}

export function useUpdateLocation() {
  const refresh = useRefreshTrip();
  return useMutation({ mutationFn: (vars: { trip: AmbulanceTrip; location: string }) => ambulanceApi.updateLocation(vars.trip.id, vars.trip.version, vars.location), onSuccess: refresh });
}

export function useCreateVehicle() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: VehicleBody) => ambulanceApi.createVehicle(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: ambulanceKeys.vehicles });
      queryClient.invalidateQueries({ queryKey: ambulanceKeys.board });
    },
  });
}

export function useSetVehicleStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { vehicle: AmbulanceVehicle; status: "AVAILABLE" | "MAINTENANCE" }) => {
      const v = vars.vehicle;
      return ambulanceApi.updateVehicle(v.id, {
        version: v.version,
        registrationNo: v.registrationNo,
        vehicleType: v.vehicleType,
        fitnessExpiresOn: v.fitnessExpiresOn,
        insuranceExpiresOn: v.insuranceExpiresOn,
        note: v.note,
        isActive: v.isActive,
        status: vars.status,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ambulanceKeys.vehicles });
      queryClient.invalidateQueries({ queryKey: ambulanceKeys.board });
    },
  });
}

export function useCreateCrew() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CrewBody) => ambulanceApi.createCrew(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: ambulanceKeys.crew });
    },
  });
}
