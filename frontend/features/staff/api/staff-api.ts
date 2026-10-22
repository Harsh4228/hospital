import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { ScheduleSession, StaffMember, StaffProfile, StaffQuery, VisitType } from "../types";
import type { StaffValues } from "../schemas/staff-schemas";

const unwrap = <T,>(res: { data: T }) => res.data;

export const staffApi = {
  list: (query: StaffQuery) => apiRequest<Page<StaffMember>>("/staff", { query: { ...query } }),
  get: (id: string) => apiRequest<{ data: StaffProfile }>(`/staff/${id}`).then(unwrap),
  create: (body: StaffValues) => apiRequest<{ data: StaffProfile }>("/staff", { method: "POST", body }).then(unwrap),
  update: (id: string, body: Partial<StaffValues> & { isActive?: boolean }) =>
    apiRequest<{ data: StaffProfile }>(`/staff/${id}`, { method: "PATCH", body }).then(unwrap),
  // Creates and links a login. Leave the password out to have one generated; it comes back once.
  createAccount: (id: string, body: { email: string; roleIds: string[]; temporaryPassword?: string }) =>
    apiRequest<{ data: StaffProfile & { temporaryPassword?: string } }>(`/staff/${id}/account`, { method: "POST", body }).then(unwrap),
  setFees: (id: string, fees: { visitType: VisitType; feeMinor: number }[]) =>
    apiRequest<{ data: StaffProfile }>(`/staff/${id}/fees`, { method: "PUT", body: { fees } }).then(unwrap),
  setSchedule: (id: string, sessions: Omit<ScheduleSession, "id">[]) =>
    apiRequest<{ data: StaffProfile }>(`/staff/${id}/schedule`, { method: "PUT", body: { sessions } }).then(unwrap),
  addLeave: (id: string, body: { startDate: string; endDate: string; reason: string | null }) =>
    apiRequest<{ data: StaffProfile }>(`/staff/${id}/leaves`, { method: "POST", body }).then(unwrap),
  cancelLeave: (id: string, leaveId: string) => apiRequest<{ data: StaffProfile }>(`/staff/${id}/leaves/${leaveId}`, { method: "DELETE" }).then(unwrap),
};
