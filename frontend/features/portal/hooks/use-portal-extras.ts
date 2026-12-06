"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { portalApi } from "../api/portal-api";
import type { FamilyLinkStatus, FeedbackKind } from "../types";

export const extrasKeys = {
  all: ["portal", "extras"] as const,
  departments: ["portal", "extras", "departments"] as const,
  doctors: (date: string, departmentId: string) => ["portal", "extras", "doctors", date, departmentId] as const,
  slots: (doctorId: string, date: string) => ["portal", "extras", "slots", doctorId, date] as const,
  records: (kind: string, patientId?: string) => ["portal", "extras", kind, patientId ?? "self"] as const,
  family: ["portal", "extras", "family"] as const,
  familyLinks: ["portal", "family-links"] as const,
  feedback: ["portal", "feedback"] as const,
};

// ---- The patient ----

export function useDepartments() {
  return useQuery({ queryKey: extrasKeys.departments, queryFn: portalApi.departments });
}

export function useDoctors(date: string, departmentId: string) {
  return useQuery({ queryKey: extrasKeys.doctors(date, departmentId), queryFn: () => portalApi.doctors(date, departmentId || undefined), enabled: !!date });
}

export function useSlots(doctorId: string, date: string) {
  return useQuery({ queryKey: extrasKeys.slots(doctorId, date), queryFn: () => portalApi.slots(doctorId, date), enabled: !!doctorId && !!date });
}

export function useBookings(patientId?: string) {
  return useQuery({ queryKey: extrasKeys.records("bookings", patientId), queryFn: () => portalApi.bookings(patientId) });
}

export function useBook() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: portalApi.book, onSuccess: () => queryClient.invalidateQueries({ queryKey: extrasKeys.all }) });
}

export function useCancelBooking(patientId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => portalApi.cancelBooking(id, { patientId, reason }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: extrasKeys.all }),
  });
}

export function useLabReports(patientId?: string) {
  return useQuery({ queryKey: extrasKeys.records("lab", patientId), queryFn: () => portalApi.labReports(patientId) });
}

export function useLabReport(id: string | null, patientId?: string) {
  return useQuery({ queryKey: [...extrasKeys.records("lab", patientId), id], queryFn: () => portalApi.labReport(id!, patientId), enabled: !!id });
}

export function usePrescriptions(patientId?: string) {
  return useQuery({ queryKey: extrasKeys.records("prescriptions", patientId), queryFn: () => portalApi.prescriptions(patientId) });
}

export function useDischargeSummaries(patientId?: string) {
  return useQuery({ queryKey: extrasKeys.records("discharge", patientId), queryFn: () => portalApi.dischargeSummaries(patientId) });
}

export function useSendFeedback() {
  return useMutation({ mutationFn: portalApi.sendFeedback });
}

export function useFamily() {
  return useQuery({ queryKey: extrasKeys.family, queryFn: portalApi.family });
}

export function useRequestFamily() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: portalApi.requestFamily, onSuccess: () => queryClient.invalidateQueries({ queryKey: extrasKeys.family }) });
}

// ---- Staff ----

export function useFamilyLinks(query: { status?: FamilyLinkStatus; page: number; pageSize: number }) {
  return useQuery({ queryKey: [...extrasKeys.familyLinks, query], queryFn: () => portalApi.familyLinks(query), placeholderData: keepPreviousData });
}

export function useDecideFamilyLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision, version }: { id: string; decision: "approve" | "reject" | "revoke"; version: number }) => portalApi.decideFamilyLink(id, decision, { version, note: null }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: extrasKeys.familyLinks }),
  });
}

export function useFeedbackList(query: { kind?: FeedbackKind; page: number; pageSize: number }) {
  return useQuery({ queryKey: [...extrasKeys.feedback, query], queryFn: () => portalApi.feedback(query), placeholderData: keepPreviousData });
}
