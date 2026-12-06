"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE } from "@/shared/lib/query-policy";
import { assetsApi, type AssetBody, type CalibrationBody, type ResolveBody, type ScheduleBody, type VisitBody } from "../api/assets-api";
import type { Asset, AssetsQuery, Breakdown, BreakdownsQuery, DueQuery } from "../types";

export const assetsKeys = {
  all: ["assets"] as const,
  list: (query: AssetsQuery) => ["assets", "list", query] as const,
  detail: (id: string) => ["assets", "detail", id] as const,
  due: (query: DueQuery) => ["assets", "due", query] as const,
  breakdowns: (query: BreakdownsQuery) => ["assets", "breakdowns", query] as const,
};

export function useAssets(query: AssetsQuery, enabled = true) {
  return useQuery({ queryKey: assetsKeys.list(query), queryFn: () => assetsApi.list(query), placeholderData: keepPreviousData, enabled });
}

export function useAsset(id: string) {
  return useQuery({ queryKey: assetsKeys.detail(id), queryFn: () => assetsApi.get(id), enabled: id !== "", ...CACHE.record });
}

export function useMaintenanceDue(query: DueQuery) {
  return useQuery({ queryKey: assetsKeys.due(query), queryFn: () => assetsApi.listDue(query), placeholderData: keepPreviousData });
}

export function useBreakdowns(query: BreakdownsQuery) {
  return useQuery({ queryKey: assetsKeys.breakdowns(query), queryFn: () => assetsApi.listBreakdowns(query), placeholderData: keepPreviousData });
}

// Asset status, schedules and tickets change together, so every change refreshes the module.
function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: assetsKeys.all });
}

function useCreate<Vars, Result>(fn: (vars: Vars, key: string) => Promise<Result>) {
  const idem = useIdempotencyKey();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (vars: Vars) => fn(vars, idem.keyFor(vars)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
  });
}

export const useCreateAsset = () => useCreate((body: AssetBody, key) => assetsApi.create(body, key));
export const useCreateSchedule = (assetId: string) => useCreate((body: ScheduleBody, key) => assetsApi.createSchedule(assetId, body, key));
export const useRecordVisit = (scheduleId: string) => useCreate((body: VisitBody, key) => assetsApi.recordVisit(scheduleId, body, key));
export const useReportBreakdown = () => useCreate((body: { assetId: string; description: string }, key) => assetsApi.reportBreakdown(body, key));
export const useRecordCalibration = (assetId: string) =>
  useCreate((vars: { body: CalibrationBody; file: File | null }, key) => assetsApi.recordCalibration(assetId, vars.body, vars.file, key));

export function useCondemnAsset() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (vars: { asset: Asset; reason: string }) => assetsApi.condemn(vars.asset.id, vars.asset.version, vars.reason), onSuccess: refresh });
}

export function useAssignBreakdown() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (vars: { breakdown: Breakdown; assignedTo: string }) => assetsApi.assignBreakdown(vars.breakdown.id, vars.breakdown.version, vars.assignedTo), onSuccess: refresh });
}

export function useResolveBreakdown() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (vars: { id: string; body: ResolveBody }) => assetsApi.resolveBreakdown(vars.id, vars.body), onSuccess: refresh });
}

