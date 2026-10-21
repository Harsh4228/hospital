"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { settingsApi, type DepartmentBody, type IdFormatBody, type ServiceBody, type TaxBody } from "../api/settings-api";
import type { DepartmentsQuery, ServicesQuery } from "../types";

export const settingsKeys = {
  hospital: ["settings", "hospital"] as const,
  departments: ["settings", "departments"] as const,
  departmentList: (query: DepartmentsQuery) => ["settings", "departments", query] as const,
  taxes: ["settings", "taxes"] as const,
  services: ["settings", "services"] as const,
  serviceList: (query: ServicesQuery) => ["settings", "services", query] as const,
  idFormats: ["settings", "id-formats"] as const,
};

export function useHospital() {
  return useQuery({ queryKey: settingsKeys.hospital, queryFn: settingsApi.getHospital });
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

export function useDepartments(query: DepartmentsQuery) {
  return useQuery({ queryKey: settingsKeys.departmentList(query), queryFn: () => settingsApi.listDepartments(query), placeholderData: keepPreviousData });
}

// For pickers: every active department, sorted by name.
export function useActiveDepartments() {
  return useDepartments({ page: 1, pageSize: 100, isActive: true });
}

export function useSaveDepartment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: DepartmentBody }) =>
      id ? settingsApi.updateDepartment(id, body) : settingsApi.createDepartment(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.departments });
      queryClient.invalidateQueries({ queryKey: settingsKeys.services });
    },
  });
}

export function useTaxes() {
  return useQuery({ queryKey: settingsKeys.taxes, queryFn: settingsApi.listTaxes });
}

export function useSaveTax() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: TaxBody }) => (id ? settingsApi.updateTax(id, body) : settingsApi.createTax(body)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.taxes });
      queryClient.invalidateQueries({ queryKey: settingsKeys.services });
    },
  });
}

export function useServices(query: ServicesQuery) {
  return useQuery({ queryKey: settingsKeys.serviceList(query), queryFn: () => settingsApi.listServices(query), placeholderData: keepPreviousData });
}

export function useSaveService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: ServiceBody }) => (id ? settingsApi.updateService(id, body) : settingsApi.createService(body)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: settingsKeys.services }),
  });
}

export function useIdFormats() {
  return useQuery({ queryKey: settingsKeys.idFormats, queryFn: settingsApi.listIdFormats });
}

export function useUpdateIdFormat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ key, body }: { key: string; body: IdFormatBody }) => settingsApi.updateIdFormat(key, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: settingsKeys.idFormats }),
  });
}
