import { apiRequest } from "@/shared/lib/api-client";
import type { VerifyBody } from "../schemas/portal-schemas";
import type { NewPortalLink, PortalLink, PortalView } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export const portalApi = {
  listLinks: (patientId: string) => apiRequest<{ data: PortalLink[] }>("/portal/links", { query: { patientId } }).then(unwrap),
  createLink: (patientId: string, idempotencyKey?: string) =>
    apiRequest<{ data: NewPortalLink }>("/portal/links", { method: "POST", body: { patientId }, idempotencyKey }).then(unwrap),
  revokeLink: (id: string) => apiRequest<{ data: PortalLink }>(`/portal/links/${id}/revoke`, { method: "POST" }).then(unwrap),

  verify: (body: VerifyBody) => apiRequest<{ data: { firstName: string } }>("/public/portal/verify", { method: "POST", body }).then(unwrap),
  me: () => apiRequest<{ data: PortalView }>("/public/portal/me").then(unwrap),
  logout: () => apiRequest<void>("/public/portal/logout", { method: "POST" }),
};
