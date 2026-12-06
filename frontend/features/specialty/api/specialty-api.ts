import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { AccessType, DialysisQuery, DialysisSession, PhysioPlan, PlanStatus, PlansQuery, Pregnancy, PregnanciesQuery, PregnancyStatus } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

interface ObstetricFields {
  gravida: number;
  para: number;
  living: number;
  abortions: number;
  riskFlags: string[];
  note: string | null;
}

export interface PregnancyBody extends ObstetricFields {
  patientId: string;
  lmp: string;
  edd: string | null;
}

export interface UpdatePregnancyBody extends ObstetricFields {
  version: number;
  edd: string;
  status: PregnancyStatus;
  endedOn: string | null;
  outcomeNote: string | null;
}

export interface VisitBody {
  visitDate: string;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  weightKg: number | null;
  fundalHeightCm: number | null;
  fetalHeartRate: number | null;
  presentation: string | null;
  oedema: string | null;
  note: string | null;
}

export interface DialysisBody {
  patientId: string;
  sessionDate: string;
  machine: string | null;
  accessType: AccessType;
  preWeightKg: number;
  postWeightKg: number | null;
  preBpSystolic: number | null;
  preBpDiastolic: number | null;
  postBpSystolic: number | null;
  postBpDiastolic: number | null;
  ufGoalMl: number | null;
  ufRemovedMl: number | null;
  durationMinutes: number | null;
  heparinUnits: number | null;
  complications: string | null;
  note: string | null;
}

export interface PlanFields {
  diagnosis: string;
  goals: string;
  frequency: string;
  plannedSessions: number;
  note: string | null;
}

export interface PlanBody extends PlanFields {
  patientId: string;
  startDate: string;
}

export interface SessionBody {
  sessionDate: string;
  modalities: string;
  exercises: string | null;
  painBefore: number | null;
  painAfter: number | null;
  note: string | null;
}

const markError = (version: number, reason: string) => ({ method: "POST" as const, body: { version, reason } });

export const specialtyApi = {
  listPregnancies: (query: PregnanciesQuery) => apiRequest<Page<Pregnancy>>("/specialty/anc/pregnancies", { query: { ...query } }),
  getPregnancy: (id: string) => apiRequest<{ data: Pregnancy }>(`/specialty/anc/pregnancies/${id}`).then(unwrap),
  createPregnancy: (body: PregnancyBody, idempotencyKey?: string) =>
    apiRequest<{ data: Pregnancy }>("/specialty/anc/pregnancies", { method: "POST", body, idempotencyKey }).then(unwrap),
  updatePregnancy: (id: string, body: UpdatePregnancyBody) => apiRequest<{ data: Pregnancy }>(`/specialty/anc/pregnancies/${id}`, { method: "PATCH", body }).then(unwrap),
  markPregnancyError: (id: string, version: number, reason: string) => apiRequest<{ data: Pregnancy }>(`/specialty/anc/pregnancies/${id}/error`, markError(version, reason)).then(unwrap),
  addVisit: (id: string, body: VisitBody, idempotencyKey?: string) =>
    apiRequest<{ data: Pregnancy }>(`/specialty/anc/pregnancies/${id}/visits`, { method: "POST", body, idempotencyKey }).then(unwrap),
  markVisitError: (id: string, visitId: string, version: number, reason: string) =>
    apiRequest<{ data: Pregnancy }>(`/specialty/anc/pregnancies/${id}/visits/${visitId}/error`, markError(version, reason)).then(unwrap),

  listDialysis: (query: DialysisQuery) => apiRequest<Page<DialysisSession>>("/specialty/dialysis/sessions", { query: { ...query } }),
  getDialysis: (id: string) => apiRequest<{ data: DialysisSession }>(`/specialty/dialysis/sessions/${id}`).then(unwrap),
  createDialysis: (body: DialysisBody, idempotencyKey?: string) =>
    apiRequest<{ data: DialysisSession }>("/specialty/dialysis/sessions", { method: "POST", body, idempotencyKey }).then(unwrap),
  markDialysisError: (id: string, version: number, reason: string) => apiRequest<{ data: DialysisSession }>(`/specialty/dialysis/sessions/${id}/error`, markError(version, reason)).then(unwrap),

  listPlans: (query: PlansQuery) => apiRequest<Page<PhysioPlan>>("/specialty/physio/plans", { query: { ...query } }),
  getPlan: (id: string) => apiRequest<{ data: PhysioPlan }>(`/specialty/physio/plans/${id}`).then(unwrap),
  createPlan: (body: PlanBody, idempotencyKey?: string) => apiRequest<{ data: PhysioPlan }>("/specialty/physio/plans", { method: "POST", body, idempotencyKey }).then(unwrap),
  updatePlan: (id: string, body: PlanFields & { version: number; status: PlanStatus }) =>
    apiRequest<{ data: PhysioPlan }>(`/specialty/physio/plans/${id}`, { method: "PATCH", body }).then(unwrap),
  markPlanError: (id: string, version: number, reason: string) => apiRequest<{ data: PhysioPlan }>(`/specialty/physio/plans/${id}/error`, markError(version, reason)).then(unwrap),
  addSession: (id: string, body: SessionBody, idempotencyKey?: string) =>
    apiRequest<{ data: PhysioPlan }>(`/specialty/physio/plans/${id}/sessions`, { method: "POST", body, idempotencyKey }).then(unwrap),
  markSessionError: (id: string, sessionId: string, version: number, reason: string) =>
    apiRequest<{ data: PhysioPlan }>(`/specialty/physio/plans/${id}/sessions/${sessionId}/error`, markError(version, reason)).then(unwrap),
};
