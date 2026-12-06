"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { patientsApi, type MergeBody } from "../api/patients-api";
import type { DocumentKind } from "../types";
import type { ConsentBody } from "../schemas/consent-schemas";
import type { MedicalHistoryValues, PatientDetailsValues, VitalsValues } from "../schemas/patient-schemas";

export const patientKeys = {
  all: ["patients"] as const,
  search: (query: { page: number; pageSize: number; search?: string; sort?: string }) => ["patients", "search", query] as const,
  detail: (id: string) => ["patients", id] as const,
  vitals: (id: string, page: number) => ["patients", id, "vitals", page] as const,
  allVitals: (id: string) => ["patients", id, "vitals"] as const,
  documents: (id: string) => ["patients", id, "documents"] as const,
  consents: (id: string) => ["patients", id, "consents"] as const,
  timeline: (id: string) => ["patients", id, "timeline"] as const,
};

export function usePatientSearch(query: Parameters<typeof patientsApi.search>[0]) {
  return useQuery({ queryKey: patientKeys.search(query), queryFn: () => patientsApi.search(query), placeholderData: keepPreviousData });
}

export function useDuplicatePairs(query: { page: number; pageSize: number }) {
  return useQuery({ queryKey: ["patients", "duplicates", query], queryFn: () => patientsApi.duplicates(query), placeholderData: keepPreviousData });
}

export function useMergePatients() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: MergeBody) => patientsApi.merge(body, idem.keyFor(body)),
    onSuccess: (patient) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: patientKeys.all });
      queryClient.setQueryData(patientKeys.detail(patient.id), patient);
    },
  });
}

export function useUploadPhoto(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: Blob) => patientsApi.uploadPhoto(id, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: patientKeys.detail(id) }),
  });
}

export function usePatient(id: string) {
  return useQuery({ queryKey: patientKeys.detail(id), queryFn: () => patientsApi.get(id), enabled: Boolean(id) });
}

export function useRegisterPatient() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: Parameters<typeof patientsApi.register>[0]) => patientsApi.register(body, idem.keyFor(body)),
    onSuccess: (patient) => {
      idem.reset();
      queryClient.setQueryData(patientKeys.detail(patient.id), patient);
      queryClient.invalidateQueries({ queryKey: ["patients", "search"] });
    },
  });
}

export function useUpdatePatient(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<PatientDetailsValues> & { version: number }) => patientsApi.update(id, body),
    onSuccess: (patient) => {
      queryClient.setQueryData(patientKeys.detail(id), patient);
      queryClient.invalidateQueries({ queryKey: ["patients", "search"] });
    },
  });
}

export function useUpdateMedicalHistory(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: MedicalHistoryValues & { version: number }) => patientsApi.updateMedicalHistory(id, body),
    onSuccess: (patient) => queryClient.setQueryData(patientKeys.detail(id), patient),
  });
}

export function useTimeline(id: string) {
  return useQuery({ queryKey: patientKeys.timeline(id), queryFn: () => patientsApi.timeline(id) });
}

export function useVitals(id: string, page: number) {
  return useQuery({ queryKey: patientKeys.vitals(id, page), queryFn: () => patientsApi.listVitals(id, { page, pageSize: 20 }), placeholderData: keepPreviousData });
}

function useInvalidatePatientRecords(id: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: patientKeys.allVitals(id) });
    queryClient.invalidateQueries({ queryKey: patientKeys.detail(id) });
    queryClient.invalidateQueries({ queryKey: patientKeys.timeline(id) });
  };
}

export function useRecordVitals(id: string) {
  const invalidate = useInvalidatePatientRecords(id);
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: VitalsValues) => patientsApi.recordVitals(id, body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      invalidate();
    },
  });
}

export function useMarkVitalsEnteredInError(id: string) {
  const invalidate = useInvalidatePatientRecords(id);
  return useMutation({ mutationFn: (vitalsId: string) => patientsApi.markVitalsEnteredInError(id, vitalsId), onSuccess: invalidate });
}

export function useDocuments(id: string) {
  return useQuery({ queryKey: patientKeys.documents(id), queryFn: () => patientsApi.listDocuments(id) });
}

export function useUploadDocument(id: string) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (input: { kind: DocumentKind; title: string; file: File }) => patientsApi.uploadDocument(id, input, idem.keyFor(input)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: patientKeys.documents(id) });
      queryClient.invalidateQueries({ queryKey: patientKeys.timeline(id) });
    },
  });
}

export function useRemoveDocument(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) => patientsApi.removeDocument(id, documentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: patientKeys.documents(id) });
      queryClient.invalidateQueries({ queryKey: patientKeys.timeline(id) });
    },
  });
}

// ---- Consents ----

export function useConsents(id: string) {
  return useQuery({ queryKey: patientKeys.consents(id), queryFn: () => patientsApi.listConsents(id) });
}

export function useRecordConsent(id: string) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: ConsentBody) => patientsApi.recordConsent(id, body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: patientKeys.consents(id) });
      queryClient.invalidateQueries({ queryKey: patientKeys.timeline(id) });
    },
  });
}

export function useWithdrawConsent(id: string) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ consentId, ...body }: { consentId: string; reason: string; version: number }) => patientsApi.withdrawConsent(id, consentId, body, idem.keyFor({ consentId, ...body })),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: patientKeys.consents(id) });
    },
  });
}

