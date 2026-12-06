import { apiRequest, type Page } from "@/shared/lib/api-client";
import type {
  CampaignChannel,
  ComplaintCategory,
  ComplaintSeverity,
  ComplaintStatus,
  CrmCampaign,
  CrmComplaint,
  CrmFeedback,
  CrmLead,
  CrmReferralReport,
  CrmReferralSource,
  CrmTask,
  CrmUserRef,
  LeadSource,
  LeadStatus,
  ListQuery,
  ReferralKind,
} from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface LeadBody {
  fullName: string;
  phone: string;
  source: LeadSource;
  interest: string | null;
  departmentId: string | null;
  campaignId: string | null;
  referralSourceId: string | null;
  ownerId: string | null;
  nextFollowUpOn: string | null;
  note: string | null;
}

export interface LeadStatusBody {
  version: number;
  status: Exclude<LeadStatus, "NEW">;
  lostReason: string | null;
  patientId: string | null;
}

export interface TaskBody {
  leadId: string;
  dueOn: string;
  note: string | null;
  ownerId: string | null;
}

export interface CampaignBody {
  name: string;
  channel: CampaignChannel;
  audience: string | null;
  startsOn: string;
  endsOn: string | null;
}

export interface ReferralSourceBody {
  name: string;
  kind: ReferralKind;
  phone: string | null;
  organisation: string | null;
}

export interface ComplaintBody {
  patientId: string | null;
  complainantName: string;
  complainantPhone: string | null;
  category: ComplaintCategory;
  severity: ComplaintSeverity;
  description: string;
  assignedTo: string | null;
}

export interface ComplaintStatusBody {
  version: number;
  status: Exclude<ComplaintStatus, "OPEN">;
  resolution: string | null;
}

export type LeadsQuery = ListQuery & { status?: LeadStatus; source?: LeadSource; campaignId?: string };
export type TasksQuery = { page: number; pageSize: number; due?: "TODAY" | "OVERDUE" | "OPEN" | "DONE"; mine?: "true"; ownerId?: string };
export type ComplaintsQuery = ListQuery & { status?: ComplaintStatus; severity?: ComplaintSeverity };

export const crmApi = {
  assignees: () => apiRequest<{ data: CrmUserRef[] }>("/crm/assignees").then(unwrap),

  listLeads: (query: LeadsQuery) => apiRequest<Page<CrmLead>>("/crm/leads", { query: { ...query } }),
  createLead: (body: LeadBody, idempotencyKey?: string) => apiRequest<{ data: CrmLead }>("/crm/leads", { method: "POST", body, idempotencyKey }).then(unwrap),
  changeLeadStatus: (id: string, body: LeadStatusBody) => apiRequest<{ data: CrmLead }>(`/crm/leads/${id}/status`, { method: "POST", body }).then(unwrap),

  listTasks: (query: TasksQuery) => apiRequest<Page<CrmTask>>("/crm/tasks", { query: { ...query } }),
  createTask: (body: TaskBody, idempotencyKey?: string) => apiRequest<{ data: CrmTask }>("/crm/tasks", { method: "POST", body, idempotencyKey }).then(unwrap),
  completeTask: (id: string, version: number, outcome: string) => apiRequest<{ data: CrmTask }>(`/crm/tasks/${id}/complete`, { method: "POST", body: { version, outcome } }).then(unwrap),

  listCampaigns: (query: ListQuery) => apiRequest<Page<CrmCampaign>>("/crm/campaigns", { query: { ...query } }),
  createCampaign: (body: CampaignBody, idempotencyKey?: string) => apiRequest<{ data: CrmCampaign }>("/crm/campaigns", { method: "POST", body, idempotencyKey }).then(unwrap),
  sendCampaignMessage: (id: string, body: string, idempotencyKey?: string) =>
    apiRequest<{ data: { queued: number; messagingEnabled: boolean; campaign: CrmCampaign } }>(`/crm/campaigns/${id}/messages`, { method: "POST", body: { body }, idempotencyKey }).then(unwrap),

  listReferralSources: (query: ListQuery & { activeOnly?: "true" }) => apiRequest<Page<CrmReferralSource>>("/crm/referral-sources", { query: { ...query } }),
  createReferralSource: (body: ReferralSourceBody, idempotencyKey?: string) =>
    apiRequest<{ data: CrmReferralSource }>("/crm/referral-sources", { method: "POST", body, idempotencyKey }).then(unwrap),
  referralReport: () => apiRequest<{ data: CrmReferralReport }>("/crm/referral-sources/report").then(unwrap),

  listComplaints: (query: ComplaintsQuery) => apiRequest<Page<CrmComplaint>>("/crm/complaints", { query: { ...query } }),
  createComplaint: (body: ComplaintBody, idempotencyKey?: string) => apiRequest<{ data: CrmComplaint }>("/crm/complaints", { method: "POST", body, idempotencyKey }).then(unwrap),
  changeComplaintStatus: (id: string, body: ComplaintStatusBody) => apiRequest<{ data: CrmComplaint }>(`/crm/complaints/${id}/status`, { method: "POST", body }).then(unwrap),

  listFeedback: (query: { page: number; pageSize: number }) => apiRequest<Page<CrmFeedback> & { available: boolean }>("/crm/feedback", { query: { ...query } }),
};
