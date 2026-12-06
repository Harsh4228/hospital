"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE } from "@/shared/lib/query-policy";
import { insuranceApi, type ClaimBody, type PayerBody, type PolicyBody, type PreauthBody, type PreauthStatusBody, type SettleBody } from "../api/insurance-api";
import type { ClaimsQuery, InsuranceClaim, InsurancePayer, InsurancePolicy, InsurancePreauth, PayersQuery, PreauthsQuery } from "../types";

export const insuranceKeys = {
  payers: ["insurance", "payers"] as const,
  payerList: (query: PayersQuery) => ["insurance", "payers", query] as const,
  policies: (patientId: string) => ["insurance", "policies", patientId] as const,
  preauths: ["insurance", "preauths"] as const,
  preauthList: (query: PreauthsQuery) => ["insurance", "preauths", "list", query] as const,
  preauth: (id: string) => ["insurance", "preauths", id] as const,
  claims: ["insurance", "claims"] as const,
  claimList: (query: ClaimsQuery) => ["insurance", "claims", "list", query] as const,
  claim: (id: string) => ["insurance", "claims", id] as const,
};

export function usePayers(query: PayersQuery) {
  return useQuery({ queryKey: insuranceKeys.payerList(query), queryFn: () => insuranceApi.listPayers(query), placeholderData: keepPreviousData });
}

export function usePolicies(patientId: string) {
  return useQuery({ queryKey: insuranceKeys.policies(patientId), queryFn: () => insuranceApi.listPolicies(patientId), enabled: patientId !== "" });
}

export function usePreauths(query: PreauthsQuery) {
  return useQuery({ queryKey: insuranceKeys.preauthList(query), queryFn: () => insuranceApi.listPreauths(query), placeholderData: keepPreviousData });
}

export function usePreauth(id: string) {
  return useQuery({ queryKey: insuranceKeys.preauth(id), queryFn: () => insuranceApi.getPreauth(id), ...CACHE.record });
}

export function useClaims(query: ClaimsQuery) {
  return useQuery({ queryKey: insuranceKeys.claimList(query), queryFn: () => insuranceApi.listClaims(query), placeholderData: keepPreviousData });
}

export function useClaim(id: string) {
  return useQuery({ queryKey: insuranceKeys.claim(id), queryFn: () => insuranceApi.getClaim(id), ...CACHE.record });
}

export function useFinalBills(patientId: string) {
  return useQuery({ queryKey: ["insurance", "bills", patientId], queryFn: () => insuranceApi.finalBills(patientId), enabled: patientId !== "" });
}

export function useAdmissionOptions(patientId: string) {
  return useQuery({ queryKey: ["insurance", "admissions", patientId], queryFn: () => insuranceApi.admissions(patientId), enabled: patientId !== "" });
}

export function useSavePayer() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { payer: InsurancePayer | null; body: PayerBody; isActive: boolean }) =>
      vars.payer ? insuranceApi.updatePayer(vars.payer.id, { ...vars.body, version: vars.payer.version, isActive: vars.isActive }) : insuranceApi.createPayer(vars.body, idem.keyFor(vars.body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: insuranceKeys.payers });
    },
  });
}

export function useSavePolicy(patientId: string) {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { policy: InsurancePolicy | null; body: PolicyBody; policyNumber: string; isActive: boolean }) =>
      vars.policy
        ? insuranceApi.updatePolicy(vars.policy.id, { ...vars.body, version: vars.policy.version, isActive: vars.isActive, ...(vars.policyNumber ? { policyNumber: vars.policyNumber } : {}) })
        : insuranceApi.createPolicy({ ...vars.body, patientId, policyNumber: vars.policyNumber }, idem.keyFor({ ...vars.body, patientId })),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: insuranceKeys.policies(patientId) });
    },
  });
}

function useStorePreauth() {
  const queryClient = useQueryClient();
  return (p: InsurancePreauth) => {
    queryClient.setQueryData(insuranceKeys.preauth(p.id), p);
    queryClient.invalidateQueries({ queryKey: insuranceKeys.preauths });
  };
}

function useStoreClaim() {
  const queryClient = useQueryClient();
  return (c: InsuranceClaim) => {
    queryClient.setQueryData(insuranceKeys.claim(c.id), c);
    queryClient.invalidateQueries({ queryKey: insuranceKeys.claims });
  };
}

export function useCreatePreauth() {
  const idem = useIdempotencyKey();
  const store = useStorePreauth();
  return useMutation({
    mutationFn: (body: PreauthBody) => insuranceApi.createPreauth(body, idem.keyFor(body)),
    onSuccess: (p) => {
      idem.reset();
      store(p);
    },
  });
}

export function usePreauthStatus(id: string) {
  const store = useStorePreauth();
  return useMutation({ mutationFn: (body: PreauthStatusBody) => insuranceApi.preauthStatus(id, body), onSuccess: store });
}

export function useRequestEnhancement(id: string) {
  const idem = useIdempotencyKey();
  const store = useStorePreauth();
  return useMutation({
    mutationFn: (body: { requestedMinor: number; reason: string }) => insuranceApi.requestEnhancement(id, body, idem.keyFor(body)),
    onSuccess: (p) => {
      idem.reset();
      store(p);
    },
  });
}

export function useDecideEnhancement(id: string) {
  const store = useStorePreauth();
  return useMutation({
    mutationFn: (vars: { enhancementId: string; approved: boolean; approvedMinor: number | null; note: string | null }) =>
      insuranceApi.decideEnhancement(id, vars.enhancementId, { approved: vars.approved, approvedMinor: vars.approvedMinor, note: vars.note }),
    onSuccess: store,
  });
}

export function useCreateClaim() {
  const idem = useIdempotencyKey();
  const store = useStoreClaim();
  return useMutation({
    mutationFn: (body: ClaimBody) => insuranceApi.createClaim(body, idem.keyFor(body)),
    onSuccess: (c) => {
      idem.reset();
      store(c);
    },
  });
}

export function useClaimStatus(id: string) {
  const store = useStoreClaim();
  return useMutation({ mutationFn: (body: { version: number; status: "SUBMITTED" | "QUERY" | "REJECTED"; note: string | null }) => insuranceApi.claimStatus(id, body), onSuccess: store });
}

export function useSettleClaim(id: string) {
  const store = useStoreClaim();
  return useMutation({ mutationFn: (body: SettleBody) => insuranceApi.settleClaim(id, body), onSuccess: store });
}
