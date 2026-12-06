"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE } from "@/shared/lib/query-policy";
import { specialtyApi, type DialysisBody, type PlanBody, type PlanFields, type PregnancyBody, type SessionBody, type UpdatePregnancyBody, type VisitBody } from "../api/specialty-api";
import type { DialysisQuery, DialysisSession, PhysioPlan, PlanStatus, PlansQuery, Pregnancy, PregnanciesQuery } from "../types";

export const specialtyKeys = {
  pregnancies: ["specialty", "pregnancies"] as const,
  pregnancyList: (q: PregnanciesQuery) => ["specialty", "pregnancies", "list", q] as const,
  pregnancy: (id: string) => ["specialty", "pregnancies", id] as const,
  dialysis: ["specialty", "dialysis"] as const,
  dialysisList: (q: DialysisQuery) => ["specialty", "dialysis", "list", q] as const,
  dialysisSession: (id: string) => ["specialty", "dialysis", id] as const,
  plans: ["specialty", "plans"] as const,
  planList: (q: PlansQuery) => ["specialty", "plans", "list", q] as const,
  plan: (id: string) => ["specialty", "plans", id] as const,
};

export const usePregnancies = (q: PregnanciesQuery) => useQuery({ queryKey: specialtyKeys.pregnancyList(q), queryFn: () => specialtyApi.listPregnancies(q), placeholderData: keepPreviousData });
export const usePregnancy = (id: string) => useQuery({ queryKey: specialtyKeys.pregnancy(id), queryFn: () => specialtyApi.getPregnancy(id), ...CACHE.record });
export const useDialysisSessions = (q: DialysisQuery) => useQuery({ queryKey: specialtyKeys.dialysisList(q), queryFn: () => specialtyApi.listDialysis(q), placeholderData: keepPreviousData });
export const useDialysisSession = (id: string) => useQuery({ queryKey: specialtyKeys.dialysisSession(id), queryFn: () => specialtyApi.getDialysis(id), ...CACHE.record });
export const usePhysioPlans = (q: PlansQuery) => useQuery({ queryKey: specialtyKeys.planList(q), queryFn: () => specialtyApi.listPlans(q), placeholderData: keepPreviousData });
export const usePhysioPlan = (id: string) => useQuery({ queryKey: specialtyKeys.plan(id), queryFn: () => specialtyApi.getPlan(id), ...CACHE.record });

function useSavePregnancy() {
  const queryClient = useQueryClient();
  return (p: Pregnancy) => {
    queryClient.setQueryData(specialtyKeys.pregnancy(p.id), p);
    queryClient.invalidateQueries({ queryKey: specialtyKeys.pregnancies });
  };
}

function useSaveDialysis() {
  const queryClient = useQueryClient();
  return (s: DialysisSession) => {
    queryClient.setQueryData(specialtyKeys.dialysisSession(s.id), s);
    queryClient.invalidateQueries({ queryKey: specialtyKeys.dialysis });
  };
}

function useSavePlan() {
  const queryClient = useQueryClient();
  return (p: PhysioPlan) => {
    queryClient.setQueryData(specialtyKeys.plan(p.id), p);
    queryClient.invalidateQueries({ queryKey: specialtyKeys.plans });
  };
}

export function useCreatePregnancy() {
  const idem = useIdempotencyKey();
  const save = useSavePregnancy();
  return useMutation({
    mutationFn: (body: PregnancyBody) => specialtyApi.createPregnancy(body, idem.keyFor(body)),
    onSuccess: (p) => {
      idem.reset();
      save(p);
    },
  });
}

export function useUpdatePregnancy(id: string) {
  const save = useSavePregnancy();
  return useMutation({ mutationFn: (body: UpdatePregnancyBody) => specialtyApi.updatePregnancy(id, body), onSuccess: save });
}

export function useAddVisit(id: string) {
  const idem = useIdempotencyKey();
  const save = useSavePregnancy();
  return useMutation({
    mutationFn: (body: VisitBody) => specialtyApi.addVisit(id, body, idem.keyFor(body)),
    onSuccess: (p) => {
      idem.reset();
      save(p);
    },
  });
}

export function useMarkPregnancyError(id: string) {
  const save = useSavePregnancy();
  return useMutation({
    mutationFn: (v: { childId?: string; version: number; reason: string }) =>
      v.childId ? specialtyApi.markVisitError(id, v.childId, v.version, v.reason) : specialtyApi.markPregnancyError(id, v.version, v.reason),
    onSuccess: save,
  });
}

export function useCreateDialysis() {
  const idem = useIdempotencyKey();
  const save = useSaveDialysis();
  return useMutation({
    mutationFn: (body: DialysisBody) => specialtyApi.createDialysis(body, idem.keyFor(body)),
    onSuccess: (s) => {
      idem.reset();
      save(s);
    },
  });
}

export function useMarkDialysisError(id: string) {
  const save = useSaveDialysis();
  return useMutation({ mutationFn: (v: { version: number; reason: string }) => specialtyApi.markDialysisError(id, v.version, v.reason), onSuccess: save });
}

export function useCreatePlan() {
  const idem = useIdempotencyKey();
  const save = useSavePlan();
  return useMutation({
    mutationFn: (body: PlanBody) => specialtyApi.createPlan(body, idem.keyFor(body)),
    onSuccess: (p) => {
      idem.reset();
      save(p);
    },
  });
}

export function useUpdatePlanStatus(plan: PhysioPlan) {
  const save = useSavePlan();
  return useMutation({
    mutationFn: (status: PlanStatus) => {
      const body: PlanFields & { version: number; status: PlanStatus } = {
        version: plan.version,
        diagnosis: plan.diagnosis,
        goals: plan.goals,
        frequency: plan.frequency,
        plannedSessions: plan.plannedSessions,
        note: plan.note,
        status,
      };
      return specialtyApi.updatePlan(plan.id, body);
    },
    onSuccess: save,
  });
}

export function useAddSession(id: string) {
  const idem = useIdempotencyKey();
  const save = useSavePlan();
  return useMutation({
    mutationFn: (body: SessionBody) => specialtyApi.addSession(id, body, idem.keyFor(body)),
    onSuccess: (p) => {
      idem.reset();
      save(p);
    },
  });
}

export function useMarkPlanError(id: string) {
  const save = useSavePlan();
  return useMutation({
    mutationFn: (v: { childId?: string; version: number; reason: string }) =>
      v.childId ? specialtyApi.markSessionError(id, v.childId, v.version, v.reason) : specialtyApi.markPlanError(id, v.version, v.reason),
    onSuccess: save,
  });
}
