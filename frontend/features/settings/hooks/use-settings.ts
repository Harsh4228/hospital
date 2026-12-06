"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { settingsApi, type DepartmentBody, type IdFormatBody, type ServiceBody, type TaxBody } from "../api/settings-api";
import type { DepartmentsQuery, Hospital, ServicesQuery } from "../types";

export const settingsKeys = {
  hospital: ["settings", "hospital"] as const,
  publicHospital: ["public", "hospital"] as const,
  departments: ["settings", "departments"] as const,
  departmentList: (query: DepartmentsQuery) => ["settings", "departments", query] as const,
  taxes: ["settings", "taxes"] as const,
  services: ["settings", "services"] as const,
  serviceList: (query: ServicesQuery) => ["settings", "services", query] as const,
  idFormats: ["settings", "id-formats"] as const,
};

// For the public website: no login needed. Changes rarely, so it is kept for five minutes.
export function usePublicHospital() {
  return useQuery({ queryKey: settingsKeys.publicHospital, queryFn: settingsApi.getPublicHospital, ...CACHE.master });
}

export function useHospital() {
  return useQuery({ queryKey: settingsKeys.hospital, queryFn: settingsApi.getHospital, ...CACHE.master });
}

export function useUpdateHospital() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: settingsApi.updateHospital,
    onSuccess: (hospital) => {
      queryClient.setQueryData(settingsKeys.hospital, hospital);
      // The session carries the hospital name, time zone and idle limit.
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
}

// The logo heads prints and the public website, so both pick up the new one.
function useLogoMutation<V>(send: (vars: V) => Promise<Hospital>, onDone?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: (hospital) => {
      onDone?.();
      queryClient.setQueryData(settingsKeys.hospital, hospital);
      queryClient.invalidateQueries({ queryKey: settingsKeys.publicHospital });
    },
  });
}

export function useUploadLogo() {
  const idem = useIdempotencyKey();
  return useLogoMutation((file: File) => settingsApi.uploadLogo(file, idem.keyFor(file)), idem.reset);
}

export function useRemoveLogo() {
  return useLogoMutation(() => settingsApi.removeLogo());
}

export function useDepartments(query: DepartmentsQuery) {
  return useQuery({ queryKey: settingsKeys.departmentList(query), queryFn: () => settingsApi.listDepartments(query), placeholderData: keepPreviousData, ...CACHE.master });
}

// For pickers: every active department, sorted by name.
export function useActiveDepartments() {
  return useDepartments({ page: 1, pageSize: 100, isActive: true });
}

export function useSaveDepartment() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    // An edit passes the version it started from; a create has none.
    mutationFn: ({ id, body, version }: { id?: string; body: DepartmentBody; version?: number }) =>
      id ? settingsApi.updateDepartment(id, { ...body, version: version! }) : settingsApi.createDepartment(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: settingsKeys.departments });
      queryClient.invalidateQueries({ queryKey: settingsKeys.services });
    },
  });
}

export function useTaxes() {
  return useQuery({ queryKey: settingsKeys.taxes, queryFn: settingsApi.listTaxes, ...CACHE.master });
}

export function useSaveTax() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, body, version }: { id?: string; body: TaxBody; version?: number }) =>
      id ? settingsApi.updateTax(id, { ...body, version: version! }) : settingsApi.createTax(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: settingsKeys.taxes });
      queryClient.invalidateQueries({ queryKey: settingsKeys.services });
    },
  });
}

export function useServices(query: ServicesQuery) {
  return useQuery({ queryKey: settingsKeys.serviceList(query), queryFn: () => settingsApi.listServices(query), placeholderData: keepPreviousData, ...CACHE.master });
}

export function useSaveService() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, body, version }: { id?: string; body: ServiceBody; version?: number }) =>
      id ? settingsApi.updateService(id, { ...body, version: version! }) : settingsApi.createService(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: settingsKeys.services });
    },
  });
}

export function useIdFormats() {
  return useQuery({ queryKey: settingsKeys.idFormats, queryFn: settingsApi.listIdFormats, ...CACHE.master });
}

export function useUpdateIdFormat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ key, body, version }: { key: string; body: IdFormatBody; version: number }) => settingsApi.updateIdFormat(key, { ...body, version }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: settingsKeys.idFormats }),
  });
}
