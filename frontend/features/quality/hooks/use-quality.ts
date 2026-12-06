"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE } from "@/shared/lib/query-policy";
import { qualityApi, type AuditBody, type CapaBody, type ChecklistBody, type IncidentBody, type IncidentUpdateBody, type IndicatorBody, type ValueBody } from "../api/quality-api";
import type { AuditsQuery, ChecklistsQuery, Incident, IncidentsQuery, IndicatorsQuery } from "../types";

export const qualityKeys = {
  all: ["quality"] as const,
  dashboard: ["quality", "dashboard"] as const,
  incidents: ["quality", "incidents"] as const,
  incidentList: (q: IncidentsQuery) => ["quality", "incidents", "list", q] as const,
  incident: (id: string) => ["quality", "incidents", id] as const,
  indicators: ["quality", "indicators"] as const,
  indicatorList: (q: IndicatorsQuery) => ["quality", "indicators", "list", q] as const,
  trend: (id: string) => ["quality", "indicators", id, "values"] as const,
  checklists: ["quality", "checklists"] as const,
  checklistList: (q: ChecklistsQuery) => ["quality", "checklists", "list", q] as const,
  audits: ["quality", "audits"] as const,
  auditList: (q: AuditsQuery) => ["quality", "audits", "list", q] as const,
};

export function useQualityDashboard() {
  return useQuery({ queryKey: qualityKeys.dashboard, queryFn: qualityApi.dashboard, ...CACHE.record });
}

export function useIncidents(query: IncidentsQuery) {
  return useQuery({ queryKey: qualityKeys.incidentList(query), queryFn: () => qualityApi.listIncidents(query), placeholderData: keepPreviousData });
}

export function useIncident(id: string) {
  return useQuery({ queryKey: qualityKeys.incident(id), queryFn: () => qualityApi.getIncident(id), enabled: id !== "", ...CACHE.record });
}

export function useIndicators(query: IndicatorsQuery) {
  return useQuery({ queryKey: qualityKeys.indicatorList(query), queryFn: () => qualityApi.listIndicators(query), placeholderData: keepPreviousData });
}

export function useIndicatorTrend(id: string) {
  return useQuery({ queryKey: qualityKeys.trend(id), queryFn: () => qualityApi.indicatorValues(id), enabled: id !== "" });
}

export function useChecklists(query: ChecklistsQuery) {
  return useQuery({ queryKey: qualityKeys.checklistList(query), queryFn: () => qualityApi.listChecklists(query), placeholderData: keepPreviousData });
}

export function useAudits(query: AuditsQuery) {
  return useQuery({ queryKey: qualityKeys.auditList(query), queryFn: () => qualityApi.listAudits(query), placeholderData: keepPreviousData });
}

export function useReportIncident() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: IncidentBody) => qualityApi.reportIncident(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: qualityKeys.incidents });
      queryClient.invalidateQueries({ queryKey: qualityKeys.dashboard });
    },
  });
}

function useStoreIncident() {
  const queryClient = useQueryClient();
  return (incident: Incident) => {
    queryClient.setQueryData(qualityKeys.incident(incident.id), incident);
    queryClient.invalidateQueries({ queryKey: qualityKeys.incidents });
    queryClient.invalidateQueries({ queryKey: qualityKeys.dashboard });
  };
}

export function useUpdateIncident(id: string) {
  const store = useStoreIncident();
  return useMutation({
    mutationFn: (body: IncidentUpdateBody) => qualityApi.updateIncident(id, body),
    onSuccess: store,
    meta: { invalidates: [qualityKeys.incident(id)] },
  });
}

export function useAddCapa(id: string) {
  const idem = useIdempotencyKey();
  const store = useStoreIncident();
  return useMutation({
    mutationFn: (body: CapaBody) => qualityApi.addCapa(id, body, idem.keyFor(body)),
    onSuccess: (incident) => {
      idem.reset();
      store(incident);
    },
  });
}

export function useSetCapaDone(id: string) {
  const store = useStoreIncident();
  return useMutation({
    mutationFn: ({ capaId, version, done }: { capaId: string; version: number; done: boolean }) => qualityApi.setCapaDone(id, capaId, version, done),
    onSuccess: store,
    meta: { invalidates: [qualityKeys.incident(id)] },
  });
}

export function useCreateIndicator() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: IndicatorBody) => qualityApi.createIndicator(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: qualityKeys.indicators });
    },
  });
}

export function useRecordValue(id: string) {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ValueBody) => qualityApi.recordValue(id, body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: qualityKeys.indicators });
      queryClient.invalidateQueries({ queryKey: qualityKeys.dashboard });
    },
    meta: { invalidates: [qualityKeys.trend(id)] },
  });
}

export function useCreateChecklist() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ChecklistBody) => qualityApi.createChecklist(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: qualityKeys.checklists });
    },
  });
}

export function useConductAudit() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AuditBody) => qualityApi.conductAudit(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: qualityKeys.audits });
    },
  });
}
