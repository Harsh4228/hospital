"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { bloodbankApi, type CrossmatchBody, type DonationBody, type DonorBody, type ReactionBody, type RequestBody } from "../api/bloodbank-api";
import type { BloodRequest, BloodUnit, DonorsQuery, RequestsQuery, UnitsQuery } from "../types";

// The blood bank keeps the stock and request screens open all shift.
const LIVE = CACHE.live(POLL.board);

export const bloodbankKeys = {
  all: ["bloodbank"] as const,
  stock: ["bloodbank", "stock"] as const,
  donors: ["bloodbank", "donors"] as const,
  donorList: (query: DonorsQuery) => ["bloodbank", "donors", "list", query] as const,
  donations: ["bloodbank", "donations"] as const,
  donationList: (query: object) => ["bloodbank", "donations", "list", query] as const,
  units: ["bloodbank", "units"] as const,
  unitList: (query: UnitsQuery) => ["bloodbank", "units", "list", query] as const,
  requests: ["bloodbank", "requests"] as const,
  requestList: (query: RequestsQuery) => ["bloodbank", "requests", "list", query] as const,
  request: (id: string) => ["bloodbank", "requests", id] as const,
};

export function useBloodStock() {
  return useQuery({ queryKey: bloodbankKeys.stock, queryFn: bloodbankApi.stock, ...LIVE });
}

export function useDonors(query: DonorsQuery) {
  return useQuery({ queryKey: bloodbankKeys.donorList(query), queryFn: () => bloodbankApi.listDonors(query), placeholderData: keepPreviousData });
}

export function useUnits(query: UnitsQuery, enabled = true) {
  return useQuery({ queryKey: bloodbankKeys.unitList(query), queryFn: () => bloodbankApi.listUnits(query), placeholderData: keepPreviousData, enabled });
}

export function usePendingDonations() {
  const query = { page: 1, pageSize: 50, screeningStatus: "PENDING" as const };
  return useQuery({ queryKey: bloodbankKeys.donationList(query), queryFn: () => bloodbankApi.listDonations(query) });
}

export function useBloodRequests(query: RequestsQuery) {
  return useQuery({ queryKey: bloodbankKeys.requestList(query), queryFn: () => bloodbankApi.listRequests(query), placeholderData: keepPreviousData, ...LIVE });
}

export function useBloodRequest(id: string) {
  return useQuery({ queryKey: bloodbankKeys.request(id), queryFn: () => bloodbankApi.getRequest(id), enabled: id !== "", ...CACHE.record });
}

// Stock, units and donations change together.
function useRefreshStock() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: bloodbankKeys.stock });
    queryClient.invalidateQueries({ queryKey: bloodbankKeys.units });
    queryClient.invalidateQueries({ queryKey: bloodbankKeys.donations });
  };
}

function useRefreshRequest() {
  const queryClient = useQueryClient();
  const refreshStock = useRefreshStock();
  return (request: BloodRequest) => {
    queryClient.setQueryData(bloodbankKeys.request(request.id), request);
    queryClient.invalidateQueries({ queryKey: bloodbankKeys.requests });
    refreshStock();
  };
}

export function useRegisterDonor() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DonorBody) => bloodbankApi.registerDonor(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: bloodbankKeys.donors });
    },
  });
}

export function useRecordDonation() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  const refreshStock = useRefreshStock();
  return useMutation({
    mutationFn: (body: DonationBody) => bloodbankApi.recordDonation(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: bloodbankKeys.donors });
      refreshStock();
    },
  });
}

export function useScreenDonation() {
  const refreshStock = useRefreshStock();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; version: number; status: "NON_REACTIVE" | "REACTIVE"; note: string | null }) => bloodbankApi.screenDonation(vars.id, vars.version, vars.status, vars.note),
    onSuccess: () => {
      refreshStock();
      queryClient.invalidateQueries({ queryKey: bloodbankKeys.donors });
    },
  });
}

export function useDiscardUnit() {
  const refreshStock = useRefreshStock();
  return useMutation({
    mutationFn: (vars: { unit: BloodUnit; reason: string }) => bloodbankApi.discardUnit(vars.unit.id, vars.unit.version, vars.reason),
    onSuccess: refreshStock,
  });
}

export function useCreateBloodRequest() {
  const idem = useIdempotencyKey();
  const refresh = useRefreshRequest();
  return useMutation({
    mutationFn: (body: RequestBody) => bloodbankApi.createRequest(body, idem.keyFor(body)),
    onSuccess: (request) => {
      idem.reset();
      refresh(request);
    },
  });
}

export function useCancelBloodRequest() {
  const refresh = useRefreshRequest();
  return useMutation({
    mutationFn: (vars: { request: BloodRequest; reason: string }) => bloodbankApi.cancelRequest(vars.request.id, vars.request.version, vars.reason),
    onSuccess: refresh,
  });
}

export function useCrossmatch(requestId: string) {
  const idem = useIdempotencyKey();
  const refresh = useRefreshRequest();
  return useMutation({
    mutationFn: (body: CrossmatchBody) => bloodbankApi.crossmatch(requestId, body, idem.keyFor(body)),
    onSuccess: (request) => {
      idem.reset();
      refresh(request);
    },
  });
}

export function useIssueUnit() {
  const refresh = useRefreshRequest();
  return useMutation({
    mutationFn: (vars: { request: BloodRequest; unitId: string }) => bloodbankApi.issue(vars.request.id, vars.request.version, vars.unitId),
    onSuccess: refresh,
  });
}

export function useRecordReaction(requestId: string) {
  const idem = useIdempotencyKey();
  const refresh = useRefreshRequest();
  return useMutation({
    mutationFn: (body: ReactionBody) => bloodbankApi.recordReaction(requestId, body, idem.keyFor(body)),
    onSuccess: (request) => {
      idem.reset();
      refresh(request);
    },
  });
}
