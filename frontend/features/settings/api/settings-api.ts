import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { Department, DepartmentKind, DepartmentsQuery, Hospital, IdFormat, IdResetRule, PublicHospital, Service, ServiceCategory, ServicesQuery, Tax } from "../types";
import type { HospitalValues } from "../schemas/settings-schemas";

export interface DepartmentBody {
  code?: string;
  name?: string;
  kind?: DepartmentKind;
  isActive?: boolean;
}

// Edits send the version of the record they started from (optimistic locking).
export type Versioned<T> = T & { version: number };

export interface TaxBody {
  name?: string;
  rateBasisPoints?: number;
  isActive?: boolean;
}

export interface ServiceBody {
  code?: string;
  name?: string;
  category?: ServiceCategory;
  departmentId?: string | null;
  priceMinor?: number;
  taxId?: string | null;
  isActive?: boolean;
}

export interface IdFormatBody {
  prefix?: string;
  includeYear?: boolean;
  padding?: number;
  resetRule?: IdResetRule;
  nextValue?: number;
}

const unwrap = <T,>(res: { data: T }) => res.data;

export const settingsApi = {
  getPublicHospital: () => apiRequest<{ data: PublicHospital }>("/public/hospital").then(unwrap),
  getHospital: () => apiRequest<{ data: Hospital }>("/settings/hospital").then(unwrap),
  updateHospital: (body: Versioned<HospitalValues>) => apiRequest<{ data: Hospital }>("/settings/hospital", { method: "PUT", body }).then(unwrap),
  uploadLogo: (file: File, idempotencyKey?: string) => {
    const form = new FormData();
    form.set("file", file);
    return apiRequest<{ data: Hospital }>("/settings/hospital/logo", { method: "POST", body: form, idempotencyKey }).then(unwrap);
  },
  removeLogo: () => apiRequest<{ data: Hospital }>("/settings/hospital/logo", { method: "DELETE" }).then(unwrap),

  listDepartments: (query: DepartmentsQuery) => apiRequest<Page<Department>>("/settings/departments", { query: { ...query } }),
  createDepartment: (body: DepartmentBody, idempotencyKey?: string) =>
    apiRequest<{ data: Department }>("/settings/departments", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateDepartment: (id: string, body: Versioned<DepartmentBody>) =>
    apiRequest<{ data: Department }>(`/settings/departments/${id}`, { method: "PATCH", body }).then(unwrap),

  listTaxes: () => apiRequest<{ data: Tax[] }>("/settings/taxes").then(unwrap),
  createTax: (body: TaxBody, idempotencyKey?: string) => apiRequest<{ data: Tax }>("/settings/taxes", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateTax: (id: string, body: Versioned<TaxBody>) => apiRequest<{ data: Tax }>(`/settings/taxes/${id}`, { method: "PATCH", body }).then(unwrap),

  listServices: (query: ServicesQuery) => apiRequest<Page<Service>>("/settings/services", { query: { ...query } }),
  createService: (body: ServiceBody, idempotencyKey?: string) =>
    apiRequest<{ data: Service }>("/settings/services", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateService: (id: string, body: Versioned<ServiceBody>) =>
    apiRequest<{ data: Service }>(`/settings/services/${id}`, { method: "PATCH", body }).then(unwrap),

  listIdFormats: () => apiRequest<{ data: IdFormat[] }>("/settings/id-formats").then(unwrap),
  updateIdFormat: (key: string, body: Versioned<IdFormatBody>) =>
    apiRequest<{ data: IdFormat }>(`/settings/id-formats/${key}`, { method: "PATCH", body }).then(unwrap),
};
