// Response types of the crm module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export const LEAD_SOURCES = ["WALK_IN", "PHONE", "WEBSITE", "CAMP", "REFERRAL", "CAMPAIGN"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];
export const SOURCE_LABELS: Record<LeadSource, string> = { WALK_IN: "Walk-in", PHONE: "Phone", WEBSITE: "Website", CAMP: "Camp", REFERRAL: "Referral", CAMPAIGN: "Campaign" };

export const LEAD_STATUSES = ["NEW", "CONTACTED", "APPOINTMENT_BOOKED", "CONVERTED", "LOST"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = { NEW: "New", CONTACTED: "Contacted", APPOINTMENT_BOOKED: "Appointment booked", CONVERTED: "Converted", LOST: "Lost" };
export const LEAD_STATUS_TONES: Record<LeadStatus, Tone> = { NEW: "info", CONTACTED: "primary", APPOINTMENT_BOOKED: "primary", CONVERTED: "success", LOST: "neutral" };
// Same rule as the API: converted and lost are final; lost from any open status.
export const LEAD_NEXT: Record<LeadStatus, LeadStatus[]> = {
  NEW: ["CONTACTED", "APPOINTMENT_BOOKED", "CONVERTED", "LOST"],
  CONTACTED: ["APPOINTMENT_BOOKED", "CONVERTED", "LOST"],
  APPOINTMENT_BOOKED: ["CONVERTED", "LOST"],
  CONVERTED: [],
  LOST: [],
};

export const CAMPAIGN_CHANNELS = ["SMS", "WHATSAPP", "EMAIL", "CAMP", "SOCIAL", "PRINT", "OTHER"] as const;
export type CampaignChannel = (typeof CAMPAIGN_CHANNELS)[number];
export const CHANNEL_LABELS: Record<CampaignChannel, string> = { SMS: "SMS", WHATSAPP: "WhatsApp", EMAIL: "Email", CAMP: "Health camp", SOCIAL: "Social media", PRINT: "Print", OTHER: "Other" };

export const REFERRAL_KINDS = ["DOCTOR", "AGENT", "HOSPITAL", "OTHER"] as const;
export type ReferralKind = (typeof REFERRAL_KINDS)[number];
export const KIND_LABELS: Record<ReferralKind, string> = { DOCTOR: "Doctor", AGENT: "Agent", HOSPITAL: "Hospital or clinic", OTHER: "Other" };

export const COMPLAINT_CATEGORIES = ["CLINICAL_CARE", "STAFF_BEHAVIOUR", "BILLING", "WAITING_TIME", "FACILITIES", "FOOD", "OTHER"] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  CLINICAL_CARE: "Clinical care",
  STAFF_BEHAVIOUR: "Staff behaviour",
  BILLING: "Billing",
  WAITING_TIME: "Waiting time",
  FACILITIES: "Facilities",
  FOOD: "Food",
  OTHER: "Other",
};
export const COMPLAINT_SEVERITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export type ComplaintSeverity = (typeof COMPLAINT_SEVERITIES)[number];
export const SEVERITY_LABELS: Record<ComplaintSeverity, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High" };
export const SEVERITY_TONES: Record<ComplaintSeverity, Tone> = { LOW: "neutral", MEDIUM: "warning", HIGH: "critical" };
export const COMPLAINT_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];
export const COMPLAINT_STATUS_LABELS: Record<ComplaintStatus, string> = { OPEN: "Open", IN_PROGRESS: "In progress", RESOLVED: "Resolved", CLOSED: "Closed" };
export const COMPLAINT_STATUS_TONES: Record<ComplaintStatus, Tone> = { OPEN: "info", IN_PROGRESS: "primary", RESOLVED: "success", CLOSED: "neutral" };
export const COMPLAINT_NEXT: Record<ComplaintStatus, Exclude<ComplaintStatus, "OPEN">[]> = {
  OPEN: ["IN_PROGRESS", "RESOLVED"],
  IN_PROGRESS: ["RESOLVED"],
  RESOLVED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: [],
};

export interface CrmUserRef {
  id: string;
  name: string | null;
}

export interface CrmNamedRef {
  id: string;
  name: string;
}

export interface PatientRef {
  id: string;
  mrn: string;
  fullName: string;
}

export interface CrmLead {
  id: string;
  fullName: string;
  phone: string;
  source: LeadSource;
  interest: string | null;
  department: CrmNamedRef | null;
  campaign: CrmNamedRef | null;
  referralSource: CrmNamedRef | null;
  status: LeadStatus;
  lostReason: string | null;
  owner: CrmUserRef | null;
  nextFollowUpOn: string | null;
  patientId: string | null;
  convertedAt: string | null;
  note: string | null;
  openTasks: number;
  createdAt: string;
  version: number;
}

export interface CrmTask {
  id: string;
  lead: { id: string; fullName: string; phone: string; status: LeadStatus };
  owner: CrmUserRef;
  dueOn: string;
  note: string | null;
  status: "OPEN" | "DONE";
  outcome: string | null;
  completedAt: string | null;
  overdue: boolean;
  createdAt: string;
  version: number;
}

export interface CrmCampaign {
  id: string;
  name: string;
  channel: CampaignChannel;
  audience: string | null;
  startsOn: string;
  endsOn: string | null;
  isActive: boolean;
  leadCount: number;
  messagesQueued: number;
  lastSentAt: string | null;
  createdAt: string;
  version: number;
}

export interface CrmReferralSource {
  id: string;
  name: string;
  kind: ReferralKind;
  phone: string | null;
  organisation: string | null;
  isActive: boolean;
  createdAt: string;
  version: number;
}

export interface CrmReferralReport {
  months: string[];
  rows: { source: { id: string; name: string; kind: ReferralKind }; counts: number[]; total: number }[];
  totals: number[];
}

export interface CrmComplaint {
  id: string;
  patient: PatientRef | null;
  complainantName: string;
  complainantPhone: string | null;
  category: ComplaintCategory;
  severity: ComplaintSeverity;
  description: string;
  assignedTo: CrmUserRef | null;
  status: ComplaintStatus;
  resolution: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  dueBy: string;
  overdue: boolean;
  tatHours: number | null;
  createdAt: string;
  version: number;
}

export interface CrmFeedback {
  id: string;
  patient: PatientRef | null;
  rating: number | null;
  comment: string | null;
  submittedAt: string;
}

export interface ListQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
}
