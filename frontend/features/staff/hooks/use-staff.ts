"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { staffApi } from "../api/staff-api";
import type { StaffValues } from "../schemas/staff-schemas";
import type { ScheduleSession, StaffProfile, StaffQuery, VisitType } from "../types";

export const staffKeys = {
  lists: ["staff", "list"] as const,
  list: (query: StaffQuery) => ["staff", "list", query] as const,
  detail: (id: string) => ["staff", id] as const,
};

export function useStaffList(query: StaffQuery) {
  return useQuery({ queryKey: staffKeys.list(query), queryFn: () => staffApi.list(query), placeholderData: keepPreviousData });
}

export function useStaffMember(id: string) {
  return useQuery({ queryKey: staffKeys.detail(id), queryFn: () => staffApi.get(id) });
}

// Every staff write returns the full profile; store it and refresh the lists.
function useStaffMutation<A, R extends StaffProfile>(mutationFn: (arg: A) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (profile) => {
      queryClient.setQueryData(staffKeys.detail(profile.id), profile);
      queryClient.invalidateQueries({ queryKey: staffKeys.lists });
    },
  });
}

export function useCreateStaff() {
  return useStaffMutation((body: StaffValues) => staffApi.create(body));
}

export function useUpdateStaff(id: string) {
  return useStaffMutation((body: Partial<StaffValues> & { isActive?: boolean; version: number }) => staffApi.update(id, body));
}

export function useCreateAccount(id: string) {
  const queryClient = useQueryClient();
  return useStaffMutation(async (body: { email: string; roleIds: string[]; temporaryPassword?: string }) => {
    const result = await staffApi.createAccount(id, body);
    // A new login also appears in the users list.
    queryClient.invalidateQueries({ queryKey: ["auth", "users"] });
    return result;
  });
}

export function useSetFees(id: string) {
  return useStaffMutation(({ fees, version }: { fees: { visitType: VisitType; feeMinor: number }[]; version: number }) => staffApi.setFees(id, fees, version));
}

export function useSetSchedule(id: string) {
  return useStaffMutation(({ sessions, version }: { sessions: Omit<ScheduleSession, "id">[]; version: number }) => staffApi.setSchedule(id, sessions, version));
}

export function useAddLeave(id: string) {
  return useStaffMutation((body: { startDate: string; endDate: string; reason: string | null }) => staffApi.addLeave(id, body));
}

export function useCancelLeave(id: string) {
  return useStaffMutation((leaveId: string) => staffApi.cancelLeave(id, leaveId));
}
