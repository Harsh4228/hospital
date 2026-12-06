"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE } from "@/shared/lib/query-policy";
import { crmApi, type CampaignBody, type ComplaintBody, type ComplaintStatusBody, type ComplaintsQuery, type LeadBody, type LeadStatusBody, type LeadsQuery, type ReferralSourceBody, type TaskBody, type TasksQuery } from "../api/crm-api";
import type { ListQuery } from "../types";

export const crmKeys = {
  all: ["crm"] as const,
  assignees: ["crm", "assignees"] as const,
  leads: ["crm", "leads"] as const,
  tasks: ["crm", "tasks"] as const,
  campaigns: ["crm", "campaigns"] as const,
  sources: ["crm", "sources"] as const,
  complaints: ["crm", "complaints"] as const,
  feedback: ["crm", "feedback"] as const,
};

const list = { placeholderData: keepPreviousData };

export const useAssignees = () => useQuery({ queryKey: crmKeys.assignees, queryFn: crmApi.assignees, ...CACHE.master });
export const useLeads = (q: LeadsQuery) => useQuery({ queryKey: [...crmKeys.leads, q], queryFn: () => crmApi.listLeads(q), ...list });
export const useTasks = (q: TasksQuery) => useQuery({ queryKey: [...crmKeys.tasks, q], queryFn: () => crmApi.listTasks(q), ...list });
export const useCampaigns = (q: ListQuery) => useQuery({ queryKey: [...crmKeys.campaigns, q], queryFn: () => crmApi.listCampaigns(q), ...list });
export const useReferralSources = (q: ListQuery & { activeOnly?: "true" }) => useQuery({ queryKey: [...crmKeys.sources, q], queryFn: () => crmApi.listReferralSources(q), ...list });
export const useReferralReport = () => useQuery({ queryKey: [...crmKeys.sources, "report"], queryFn: crmApi.referralReport });
export const useComplaints = (q: ComplaintsQuery) => useQuery({ queryKey: [...crmKeys.complaints, q], queryFn: () => crmApi.listComplaints(q), ...list });
export const useFeedback = (q: { page: number; pageSize: number }) => useQuery({ queryKey: [...crmKeys.feedback, q], queryFn: () => crmApi.listFeedback(q), ...list });

// A create mutation that is idempotent and refreshes the given lists.
function useCreate<B extends object, R>(fn: (body: B, key?: string) => Promise<R>, keys: readonly (readonly unknown[])[]) {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: B) => fn(body, idem.keyFor(body)),
    meta: { invalidates: keys },
    onSuccess: () => {
      idem.reset();
      keys.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
    },
  });
}

function useChange<V, R>(fn: (vars: V) => Promise<R>, keys: readonly (readonly unknown[])[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    meta: { invalidates: keys },
    onSuccess: () => keys.forEach((queryKey) => queryClient.invalidateQueries({ queryKey })),
  });
}

export const useCreateLead = () => useCreate((b: LeadBody, k) => crmApi.createLead(b, k), [crmKeys.leads, crmKeys.campaigns, crmKeys.sources]);
export const useChangeLeadStatus = () => useChange(({ id, body }: { id: string; body: LeadStatusBody }) => crmApi.changeLeadStatus(id, body), [crmKeys.leads, crmKeys.tasks]);
export const useCreateTask = () => useCreate((b: TaskBody, k) => crmApi.createTask(b, k), [crmKeys.tasks, crmKeys.leads]);
export const useCompleteTask = () => useChange(({ id, version, outcome }: { id: string; version: number; outcome: string }) => crmApi.completeTask(id, version, outcome), [crmKeys.tasks, crmKeys.leads]);
export const useCreateCampaign = () => useCreate((b: CampaignBody, k) => crmApi.createCampaign(b, k), [crmKeys.campaigns]);
export const useSendCampaignMessage = (id: string) => useCreate((b: { body: string }, k) => crmApi.sendCampaignMessage(id, b.body, k), [crmKeys.campaigns]);
export const useCreateReferralSource = () => useCreate((b: ReferralSourceBody, k) => crmApi.createReferralSource(b, k), [crmKeys.sources]);
export const useCreateComplaint = () => useCreate((b: ComplaintBody, k) => crmApi.createComplaint(b, k), [crmKeys.complaints]);
export const useChangeComplaintStatus = () => useChange(({ id, body }: { id: string; body: ComplaintStatusBody }) => crmApi.changeComplaintStatus(id, body), [crmKeys.complaints]);
