'use client';

import { useQuery } from '@tanstack/react-query';
import { ipdApi } from '../api/ipd-api';
import type { IpdAdmissionStatus } from '../types';

export const ipdKeys = {
  all: ['ipd'] as const,
  list: (filter?: {
    status?: IpdAdmissionStatus;
    patientId?: string;
    wardId?: string;
    doctorId?: string;
    search?: string;
  }) => ['ipd', 'admissions', filter] as const,
  detail: (id: string) => ['ipd', 'admission', id] as const,
  notes: (id: string) => ['ipd', 'notes', id] as const,
  medications: (id: string) => ['ipd', 'medications', id] as const,
  bill: (id: string) => ['ipd', 'bill', id] as const,
};

export function useAdmissions(filter?: {
  status?: IpdAdmissionStatus;
  patientId?: string;
  wardId?: string;
  doctorId?: string;
  search?: string;
}) {
  const query = useQuery({
    queryKey: ipdKeys.list(filter),
    queryFn: () => ipdApi.listAdmissions(filter),
  });

  return {
    admissions: query.data?.data ?? [],
    loading: query.isPending,
    error: query.error ? query.error.message : null,
    refresh: query.refetch,
  };
}

export function useAdmission(id: string) {
  const query = useQuery({
    queryKey: ipdKeys.detail(id),
    queryFn: () => ipdApi.getAdmission(id),
    enabled: Boolean(id),
  });

  return {
    admission: query.data?.data ?? null,
    loading: query.isPending,
    error: query.error ? query.error.message : null,
    refresh: query.refetch,
  };
}

export function useAdmissionNotes(admissionId: string) {
  const query = useQuery({
    queryKey: ipdKeys.notes(admissionId),
    queryFn: () => ipdApi.listNotes(admissionId),
    enabled: Boolean(admissionId),
  });

  return {
    notes: query.data?.data ?? [],
    loading: query.isPending,
    error: query.error ? query.error.message : null,
    refresh: query.refetch,
  };
}

export function useAdmissionMedications(admissionId: string) {
  const query = useQuery({
    queryKey: ipdKeys.medications(admissionId),
    queryFn: () => ipdApi.listMedications(admissionId),
    enabled: Boolean(admissionId),
  });

  return {
    medications: query.data?.data ?? [],
    loading: query.isPending,
    error: query.error ? query.error.message : null,
    refresh: query.refetch,
  };
}

export function useAdmissionBill(admissionId: string) {
  const query = useQuery({
    queryKey: ipdKeys.bill(admissionId),
    queryFn: () => ipdApi.getRunningBill(admissionId),
    enabled: Boolean(admissionId),
  });

  return {
    bill: query.data?.data ?? null,
    loading: query.isPending,
    error: query.error ? query.error.message : null,
    refresh: query.refetch,
  };
}
