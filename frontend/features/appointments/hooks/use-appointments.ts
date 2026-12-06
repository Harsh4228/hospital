"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CACHE, POLL } from "@/shared/lib/query-policy";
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
  queueBoard: (query: { doctorId?: string; departmentId?: string }) => ["appointments", "queue-board", query] as const,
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
    ...(live ? CACHE.live(POLL.board) : {}),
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

export function useSendReminder() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (id: string) => appointmentsApi.remind(id, idem.keyFor({ id, remind: true })),
    onSuccess: () => {
      idem.reset();
      invalidateAll(queryClient);
    },
  });
}

export function useSetVideoLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; videoLink: string | null; version: number }) => appointmentsApi.setVideoLink(id, body),
    onSuccess: () => invalidateAll(queryClient),
  });
}

export function useCallNext() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (doctorId: string) => appointmentsApi.callNext(doctorId, idem.keyFor({ doctorId, callNext: true })),
    onSuccess: () => {
      idem.reset();
      invalidateAll(queryClient);
    },
  });
}

// The waiting-room TV refreshes every 10 seconds, and keeps the last board if one refresh fails.
export function useQueueBoard(query: { doctorId?: string; departmentId?: string }) {
  return useQuery({
    queryKey: appointmentKeys.queueBoard(query),
    queryFn: () => appointmentsApi.queueBoard(query),
    ...CACHE.display,
    placeholderData: keepPreviousData,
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
