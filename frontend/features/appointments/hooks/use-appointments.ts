"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { appointmentsApi } from "../api/appointments-api";
import type { BookingBody } from "../schemas/appointment-schemas";
import type { AppointmentsQuery, StatusTarget } from "../types";

export const appointmentKeys = {
  all: ["appointments"] as const,
  doctors: (date: string, departmentId?: string) => ["appointments", "doctors", date, departmentId ?? ""] as const,
  slots: (doctorId: string, date: string) => ["appointments", "slots", doctorId, date] as const,
  lists: ["appointments", "list"] as const,
  list: (query: AppointmentsQuery) => ["appointments", "list", query] as const,
};

// Any booking or queue change moves slots, counts and every list.
function invalidateAll(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: appointmentKeys.all });
}

export function useDoctorDays(date: string, departmentId?: string) {
  return useQuery({ queryKey: appointmentKeys.doctors(date, departmentId), queryFn: () => appointmentsApi.listDoctors(date, departmentId), enabled: date !== "" });
}

export function useSlots(doctorId: string, date: string) {
  return useQuery({ queryKey: appointmentKeys.slots(doctorId, date), queryFn: () => appointmentsApi.getSlots(doctorId, date), enabled: doctorId !== "" && date !== "" });
}

// The queue refreshes itself every 30 seconds, so the desk and the doctor see the same list.
export function useAppointments(query: AppointmentsQuery, { live = false, enabled = true } = {}) {
  return useQuery({
    queryKey: appointmentKeys.list(query),
    queryFn: () => appointmentsApi.list(query),
    placeholderData: keepPreviousData,
    refetchInterval: live ? 30_000 : false,
    enabled,
  });
}

export function useBookAppointment() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: BookingBody) => appointmentsApi.book(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      invalidateAll(queryClient);
    },
  });
}

export function useChangeStatus() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; status: StatusTarget; reason: string | null; version: number }) => appointmentsApi.changeStatus(id, body, idem.keyFor({ id, ...body })),
    onSuccess: () => {
      idem.reset();
      invalidateAll(queryClient);
    },
  });
}

export function useReschedule() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; date: string; time: string; doctorId?: string; version: number }) => appointmentsApi.reschedule(id, body, idem.keyFor({ id, ...body })),
    onSuccess: () => {
      idem.reset();
      invalidateAll(queryClient);
    },
  });
}
