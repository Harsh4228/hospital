"use client";

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { aiApi, type AiRequestsQuery } from "../api/ai-api";
import type { AiLanguage } from "../types";

export const aiKeys = {
  status: ["ai", "status"] as const,
  requests: (query: AiRequestsQuery) => ["ai", "requests", query] as const,
  usage: (query: object) => ["ai", "usage", query] as const,
};

// Whether AI helpers are on. Screens hide their AI buttons while it is false or unknown.
export function useAiStatus() {
  return useQuery({ queryKey: aiKeys.status, queryFn: aiApi.status, staleTime: 5 * 60_000 });
}

// Drafts are not saved anywhere, so these mutations invalidate nothing.
export function useDischargeSummaryDraft() {
  return useMutation({ mutationFn: (admissionId: string) => aiApi.dischargeSummary(admissionId) });
}

export function useConsultNoteDraft() {
  return useMutation({ mutationFn: ({ text, patientId }: { text: string; patientId: string | null }) => aiApi.consultNote(text, patientId) });
}

export function useLabExplanationDraft() {
  return useMutation({ mutationFn: ({ labOrderId, language }: { labOrderId: string; language: AiLanguage }) => aiApi.labExplanation(labOrderId, language) });
}

export function useAiRequests(query: AiRequestsQuery) {
  return useQuery({ queryKey: aiKeys.requests(query), queryFn: () => aiApi.listRequests(query), placeholderData: keepPreviousData });
}

export function useAiUsage(query: { from?: string; to?: string }) {
  return useQuery({ queryKey: aiKeys.usage(query), queryFn: () => aiApi.usage(query), placeholderData: keepPreviousData });
}
