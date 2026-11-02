"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { portalApi } from "../api/portal-api";
import type { VerifyBody } from "../schemas/portal-schemas";

export const portalKeys = {
  links: (patientId: string) => ["portal", "links", patientId] as const,
  view: ["portal", "view"] as const,
};

// ---- Staff ----

export function usePortalLinks(patientId: string) {
  return useQuery({ queryKey: portalKeys.links(patientId), queryFn: () => portalApi.listLinks(patientId) });
}

export function useCreateLink(patientId: string) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: () => portalApi.createLink(patientId, idem.keyFor({ patientId })),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: portalKeys.links(patientId) });
    },
  });
}

export function useRevokeLink(patientId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => portalApi.revokeLink(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.links(patientId) }),
  });
}

// ---- The patient ----

// Asks once on load: an open view (cookie) shows straight away, otherwise the details form.
export function usePortalView() {
  return useQuery({ queryKey: portalKeys.view, queryFn: portalApi.me, retry: false });
}

export function useVerify() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: VerifyBody) => portalApi.verify(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.view }),
  });
}

export function useClosePortal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: portalApi.logout,
    onSuccess: () => queryClient.removeQueries({ queryKey: portalKeys.view }),
  });
}
