"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { hrApi, type ApplyLeaveBody, type CredentialBody, type LeaveTypeBody, type RosterBody, type ShiftBody, type StructureBody } from "../api/hr-api";
import type { CredentialsQuery, HrAttendance, HrMonthAttendance, HrPayrollRunDetail, LeaveQuery } from "../types";

export const hrKeys = {
  shifts: ["hr", "shifts"] as const,
  roster: (departmentId: string, weekStart: string) => ["hr", "roster", departmentId, weekStart] as const,
  attendance: ["hr", "attendance"] as const,
  month: (staffId: string, month: string) => ["hr", "attendance", staffId, month] as const,
  selfMonth: (month: string) => ["hr", "attendance", "me", month] as const,
  leaveTypes: ["hr", "leave-types"] as const,
  leave: ["hr", "leave"] as const,
  leaveList: (query: object) => ["hr", "leave", "list", query] as const,
  ownLeave: (query: object) => ["hr", "leave", "me", query] as const,
  ownBalance: (year: number) => ["hr", "leave", "balance", year] as const,
  credentials: ["hr", "credentials"] as const,
  credentialList: (query: CredentialsQuery) => ["hr", "credentials", query] as const,
  structures: ["hr", "structures"] as const,
  structureList: (query: object) => ["hr", "structures", query] as const,
  runs: ["hr", "runs"] as const,
  runList: (query: object) => ["hr", "runs", "list", query] as const,
  run: (id: string) => ["hr", "runs", id] as const,
  payslip: (id: string) => ["hr", "payslips", id] as const,
};

// ---- Roster ----

export function useShifts() {
  return useQuery({ queryKey: hrKeys.shifts, queryFn: hrApi.listShifts });
}

export function useCreateShift() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: ShiftBody) => hrApi.createShift(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: hrKeys.shifts });
    },
  });
}

export function useRoster(departmentId: string, weekStart: string) {
  return useQuery({ queryKey: hrKeys.roster(departmentId, weekStart), queryFn: () => hrApi.roster(departmentId, weekStart), enabled: departmentId !== "" && weekStart !== "" });
}

export function useSaveRoster() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: RosterBody) => hrApi.saveRoster(body),
    onSuccess: (roster) => queryClient.setQueryData(hrKeys.roster(roster.departmentId, roster.weekStart), roster),
  });
}

// ---- Attendance ----

export function useMonthAttendance(staffId: string, month: string) {
  return useQuery({ queryKey: hrKeys.month(staffId, month), queryFn: () => hrApi.month(staffId, month), enabled: staffId !== "" });
}

export function useSelfMonth(month: string) {
  return useQuery({ queryKey: hrKeys.selfMonth(month), queryFn: () => hrApi.selfMonth(month) });
}

// Puts a saved check-in/out into every cached month that holds its day, so the buttons switch at
// once, then refetches so the day's status (present, half day) comes from the server.
function applyAttendance(queryClient: QueryClient, record: HrAttendance) {
  queryClient.setQueriesData<HrMonthAttendance>({ queryKey: hrKeys.attendance }, (month) =>
    month && month.staffId === record.staffId
      ? { ...month, days: month.days.map((d) => (d.date === record.workDate ? { ...d, attendance: record } : d)) }
      : month,
  );
  return queryClient.invalidateQueries({ queryKey: hrKeys.attendance });
}

export function useMarkAttendance() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ staffId, kind }: { staffId: string; kind: "in" | "out" }) =>
      kind === "in" ? hrApi.checkIn(staffId, idem.keyFor({ staffId, kind })) : hrApi.checkOut(staffId, idem.keyFor({ staffId, kind })),
    onSuccess: (record) => {
      idem.reset();
      return applyAttendance(queryClient, record);
    },
  });
}

export function useSelfAttendance() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (kind: "in" | "out") => (kind === "in" ? hrApi.selfCheckIn(idem.keyFor({ kind })) : hrApi.selfCheckOut(idem.keyFor({ kind }))),
    onSuccess: (record) => {
      idem.reset();
      return applyAttendance(queryClient, record);
    },
  });
}

// ---- Leave ----

export function useLeaveTypes() {
  return useQuery({ queryKey: hrKeys.leaveTypes, queryFn: hrApi.leaveTypes });
}

export function useCreateLeaveType() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: LeaveTypeBody) => hrApi.createLeaveType(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: hrKeys.leaveTypes });
    },
  });
}

export function useLeaveList(query: LeaveQuery) {
  return useQuery({ queryKey: hrKeys.leaveList(query), queryFn: () => hrApi.listLeave(query), placeholderData: keepPreviousData });
}

export function useOwnLeave(query: { page: number; pageSize: number }) {
  return useQuery({ queryKey: hrKeys.ownLeave(query), queryFn: () => hrApi.ownLeave(query), placeholderData: keepPreviousData });
}

export function useOwnBalance(year: number) {
  return useQuery({ queryKey: hrKeys.ownBalance(year), queryFn: () => hrApi.ownBalance(year) });
}

export function useApplyLeave() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: ApplyLeaveBody) => hrApi.applyLeave(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: hrKeys.leave });
    },
  });
}

export function useDecideLeave() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision, version, note }: { id: string; decision: "approve" | "reject" | "cancel"; version: number; note?: string | null }) =>
      decision === "cancel" ? hrApi.cancelLeave(id, version) : hrApi.decideLeave(id, decision, version, note ?? null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: hrKeys.leave }),
  });
}

// ---- Credentials ----

export function useCredentials(query: CredentialsQuery) {
  return useQuery({ queryKey: hrKeys.credentialList(query), queryFn: () => hrApi.listCredentials(query), placeholderData: keepPreviousData });
}

export function useCreateCredential() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: async ({ body, file }: { body: CredentialBody & { staffId: string }; file: File | null }) => {
      const created = await hrApi.createCredential(body, idem.keyFor(body));
      return file ? hrApi.uploadCredentialDocument(created.id, file) : created;
    },
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: hrKeys.credentials });
    },
  });
}

// ---- Payroll ----

export function useStructures(query: { page: number; pageSize: number }) {
  return useQuery({ queryKey: hrKeys.structureList(query), queryFn: () => hrApi.listStructures(query), placeholderData: keepPreviousData });
}

export function useSaveStructure() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ staffId, body }: { staffId: string; body: StructureBody }) => hrApi.saveStructure(staffId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: hrKeys.structures }),
  });
}

export function useRuns(query: { page: number; pageSize: number }) {
  return useQuery({ queryKey: hrKeys.runList(query), queryFn: () => hrApi.listRuns(query), placeholderData: keepPreviousData });
}

export function useRun(id: string) {
  return useQuery({ queryKey: hrKeys.run(id), queryFn: () => hrApi.getRun(id), enabled: id !== "" });
}

export function useCreateRun() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: { year: number; month: number }) => hrApi.createRun(body, idem.keyFor(body)),
    onSuccess: (run) => {
      idem.reset();
      queryClient.setQueryData(hrKeys.run(run.id), run);
      queryClient.invalidateQueries({ queryKey: hrKeys.runs });
    },
  });
}

export function useRunAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ run, action }: { run: HrPayrollRunDetail; action: "recompute" | "finalise" }) =>
      action === "recompute" ? hrApi.recomputeRun(run.id, run.version) : hrApi.finaliseRun(run.id, run.version),
    onSuccess: (run) => {
      queryClient.setQueryData(hrKeys.run(run.id), run);
      queryClient.invalidateQueries({ queryKey: hrKeys.runs });
    },
  });
}

export function usePayslip(id: string) {
  return useQuery({ queryKey: hrKeys.payslip(id), queryFn: () => hrApi.getPayslip(id), enabled: id !== "" });
}
