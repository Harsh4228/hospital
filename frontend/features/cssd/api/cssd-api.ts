import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { CssdCycle, CssdSet, CssdSetDetail, CyclesQuery, IndicatorResult, Method, SetContentItem, SetsQuery } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface SetBody {
  code: string;
  name: string;
  contents: SetContentItem[];
  departmentId: string | null;
  sterileDays: number;
  isActive: boolean;
}

export interface CycleBody {
  sterilizerName: string;
  loadNumber: string;
  method: Method;
  startedAt?: string;
  setIds: string[];
  note: string | null;
}

export interface ResultsBody {
  version: number;
  chemicalResult?: IndicatorResult;
  biologicalResult?: IndicatorResult;
  endedAt?: string | null;
  note: string | null;
}

export const cssdApi = {
  listSets: (query: SetsQuery) => apiRequest<Page<CssdSet>>("/cssd/sets", { query: { ...query } }),
  getSet: (id: string) => apiRequest<{ data: CssdSetDetail }>(`/cssd/sets/${id}`).then(unwrap),
  createSet: (body: SetBody, idempotencyKey?: string) => apiRequest<{ data: CssdSet }>("/cssd/sets", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateSet: (id: string, body: Partial<SetBody> & { version: number }) => apiRequest<{ data: CssdSet }>(`/cssd/sets/${id}`, { method: "PATCH", body }).then(unwrap),
  issueSet: (id: string, body: { version: number; departmentId: string; note: string | null }, idempotencyKey?: string) =>
    apiRequest<{ data: CssdSet }>(`/cssd/sets/${id}/issue`, { method: "POST", body, idempotencyKey }).then(unwrap),
  returnSet: (id: string, body: { version: number; note: string | null }, idempotencyKey?: string) =>
    apiRequest<{ data: CssdSet }>(`/cssd/sets/${id}/return`, { method: "POST", body, idempotencyKey }).then(unwrap),

  listCycles: (query: CyclesQuery) => apiRequest<Page<CssdCycle>>("/cssd/cycles", { query: { ...query } }),
  getCycle: (id: string) => apiRequest<{ data: CssdCycle }>(`/cssd/cycles/${id}`).then(unwrap),
  createCycle: (body: CycleBody, idempotencyKey?: string) => apiRequest<{ data: CssdCycle }>("/cssd/cycles", { method: "POST", body, idempotencyKey }).then(unwrap),
  recordResults: (id: string, body: ResultsBody, idempotencyKey?: string) =>
    apiRequest<{ data: CssdCycle }>(`/cssd/cycles/${id}/results`, { method: "POST", body, idempotencyKey }).then(unwrap),
};
