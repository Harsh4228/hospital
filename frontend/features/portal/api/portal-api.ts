import { apiRequest } from "@/shared/lib/api-client";
import type { VerifyBody } from "../schemas/portal-schemas";
import type {
  FamilyLinkStatus,
  FeedbackKind,
  NewPortalLink,
  Page,
  PortalBooking,
  PortalDepartment,
  PortalDischargeSummary,
  PortalDoctor,
  PortalFamilyLink,
  PortalFamilyMember,
  PortalFeedback,
  PortalLabReport,
  PortalLabReportSummary,
  PortalLink,
  PortalPrescription,
  PortalSlots,
  PortalView,
} from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export const portalApi = {
  listLinks: (patientId: string) => apiRequest<{ data: PortalLink[] }>("/portal/links", { query: { patientId } }).then(unwrap),
  createLink: (patientId: string, idempotencyKey?: string) =>
    apiRequest<{ data: NewPortalLink }>("/portal/links", { method: "POST", body: { patientId }, idempotencyKey }).then(unwrap),
  revokeLink: (id: string) => apiRequest<{ data: PortalLink }>(`/portal/links/${id}/revoke`, { method: "POST" }).then(unwrap),

  verify: (body: VerifyBody) => apiRequest<{ data: { firstName: string } }>("/public/portal/verify", { method: "POST", body }).then(unwrap),
  me: () => apiRequest<{ data: PortalView }>("/public/portal/me").then(unwrap),
  logout: () => apiRequest<void>("/public/portal/logout", { method: "POST" }),

  // ---- Patient extras ----
  departments: () => apiRequest<{ data: PortalDepartment[] }>("/public/portal/departments").then(unwrap),
  doctors: (date: string, departmentId?: string) => apiRequest<{ data: PortalDoctor[] }>("/public/portal/doctors", { query: { date, departmentId } }).then(unwrap),
  slots: (doctorId: string, date: string) => apiRequest<{ data: PortalSlots }>("/public/portal/slots", { query: { doctorId, date } }).then(unwrap),
  bookings: (patientId?: string) => apiRequest<{ data: PortalBooking[] }>("/public/portal/bookings", { query: { patientId } }).then(unwrap),
  book: (body: { patientId?: string; doctorId: string; date: string; time: string; reason: string | null }) =>
    apiRequest<{ data: PortalBooking }>("/public/portal/bookings", { method: "POST", body }).then(unwrap),
  cancelBooking: (id: string, body: { patientId?: string; reason: string }) =>
    apiRequest<{ data: PortalBooking }>(`/public/portal/bookings/${id}/cancel`, { method: "POST", body }).then(unwrap),
  labReports: (patientId?: string) => apiRequest<{ data: PortalLabReportSummary[] }>("/public/portal/lab-reports", { query: { patientId } }).then(unwrap),
  labReport: (id: string, patientId?: string) => apiRequest<{ data: PortalLabReport }>(`/public/portal/lab-reports/${id}`, { query: { patientId } }).then(unwrap),
  prescriptions: (patientId?: string) => apiRequest<{ data: PortalPrescription[] }>("/public/portal/prescriptions", { query: { patientId } }).then(unwrap),
  dischargeSummaries: (patientId?: string) => apiRequest<{ data: PortalDischargeSummary[] }>("/public/portal/discharge-summaries", { query: { patientId } }).then(unwrap),
  sendFeedback: (body: { patientId?: string; appointmentId: string | null; kind: FeedbackKind; category: string; rating: number; comment: string | null }) =>
    apiRequest<{ data: { id: string } }>("/public/portal/feedback", { method: "POST", body }).then(unwrap),
  family: () => apiRequest<{ data: PortalFamilyMember[] }>("/public/portal/family").then(unwrap),
  requestFamily: (body: { mrn: string; dateOfBirth: string; relation: string }) =>
    apiRequest<{ data: PortalFamilyMember }>("/public/portal/family", { method: "POST", body }).then(unwrap),

  // ---- Staff extras ----
  familyLinks: (query: { status?: FamilyLinkStatus; page: number; pageSize: number }) => apiRequest<Page<PortalFamilyLink>>("/portal/family-links", { query }),
  decideFamilyLink: (id: string, decision: "approve" | "reject" | "revoke", body: { version: number; note: string | null }) =>
    apiRequest<{ data: PortalFamilyLink }>(`/portal/family-links/${id}/${decision}`, { method: "POST", body }).then(unwrap),
  feedback: (query: { kind?: FeedbackKind; page: number; pageSize: number }) => apiRequest<Page<PortalFeedback>>("/portal/feedback", { query }),
};
