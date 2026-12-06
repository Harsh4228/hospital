"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE } from "@/shared/lib/query-policy";
import { accountsApi, type LedgerBody, type VoucherBody } from "../api/accounts-api";
import type { AccountNature, VouchersQuery } from "../types";

export const accountsKeys = {
  all: ["accounts"] as const,
  chart: ["accounts", "chart"] as const,
  vouchers: ["accounts", "vouchers"] as const,
  voucherList: (query: VouchersQuery) => ["accounts", "vouchers", "list", query] as const,
  statement: (id: string, from: string, to: string) => ["accounts", "statement", id, from, to] as const,
  trialBalance: (asOn: string) => ["accounts", "trial-balance", asOn] as const,
  dayEnd: (date: string) => ["accounts", "day-end", date] as const,
  dayBook: (date: string) => ["accounts", "day-book", date] as const,
};

export function useChart() {
  return useQuery({ queryKey: accountsKeys.chart, queryFn: accountsApi.chart, ...CACHE.master });
}

export function useVouchers(query: VouchersQuery) {
  return useQuery({ queryKey: accountsKeys.voucherList(query), queryFn: () => accountsApi.listVouchers(query), placeholderData: keepPreviousData });
}

export function useLedgerStatement(id: string, from: string, to: string) {
  return useQuery({ queryKey: accountsKeys.statement(id, from, to), queryFn: () => accountsApi.statement(id, { from, to }), enabled: id !== "" && from !== "" && to !== "" });
}

export function useTrialBalance(asOn: string) {
  return useQuery({ queryKey: accountsKeys.trialBalance(asOn), queryFn: () => accountsApi.trialBalance(asOn), enabled: asOn !== "" });
}

export function useDayEnd(date: string) {
  return useQuery({ queryKey: accountsKeys.dayEnd(date), queryFn: () => accountsApi.dayEnd(date), enabled: date !== "" });
}

export function useDayBook(date: string) {
  return useQuery({ queryKey: accountsKeys.dayBook(date), queryFn: () => accountsApi.dayBook(date), enabled: date !== "" });
}

// Any posting changes balances everywhere.
function useRefreshBooks() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: accountsKeys.all });
}

export function useCreateGroup() {
  const idem = useIdempotencyKey();
  const refresh = useRefreshBooks();
  return useMutation({
    mutationFn: (body: { code: string; name: string; nature: AccountNature }) => accountsApi.createGroup(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
  });
}

export function useCreateLedger() {
  const idem = useIdempotencyKey();
  const refresh = useRefreshBooks();
  return useMutation({
    mutationFn: (body: LedgerBody) => accountsApi.createLedger(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
  });
}

export function useCreateVoucher() {
  const idem = useIdempotencyKey();
  const refresh = useRefreshBooks();
  return useMutation({
    mutationFn: (body: VoucherBody) => accountsApi.createVoucher(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
  });
}

export function useReverseVoucher() {
  const refresh = useRefreshBooks();
  return useMutation({
    mutationFn: ({ id, version, reason }: { id: string; version: number; reason: string }) => accountsApi.reverseVoucher(id, version, reason),
    onSuccess: refresh,
    meta: { invalidates: [accountsKeys.vouchers] },
  });
}

export function usePostDayEnd() {
  const idem = useIdempotencyKey();
  const refresh = useRefreshBooks();
  return useMutation({
    mutationFn: (date: string) => accountsApi.postDayEnd(date, idem.keyFor({ date })),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
  });
}
