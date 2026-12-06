"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { billingApi, type CorporateBody, type TariffBody } from "../api/billing-api";
import type { BillBody, PaymentBody } from "../schemas/billing-schemas";
import type { BillDetail, BillsQuery, PaymentsQuery, TariffRate } from "../types";

export const billingKeys = {
  all: ["billing"] as const,
  bills: ["billing", "bills"] as const,
  billList: (query: BillsQuery) => ["billing", "bills", "list", query] as const,
  bill: (id: string) => ["billing", "bills", id] as const,
  payments: ["billing", "payments"] as const,
  paymentList: (query: PaymentsQuery) => ["billing", "payments", query] as const,
  accounts: ["billing", "accounts"] as const,
  account: (patientId: string) => ["billing", "accounts", patientId] as const,
  services: ["billing", "services"] as const,
  patientServices: (patientId: string, page: number) => ["billing", "services", patientId, page] as const,
  collections: ["billing", "collections"] as const,
  collectionsOn: (date: string) => ["billing", "collections", date] as const,
  tariffs: ["billing", "tariffs"] as const,
  tariffList: (query: object) => ["billing", "tariffs", "list", query] as const,
  tariff: (id: string) => ["billing", "tariffs", id] as const,
  patientTariffs: ["billing", "tariff-for-patient"] as const,
  patientTariff: (patientId: string) => ["billing", "tariff-for-patient", patientId] as const,
  corporates: ["billing", "corporates"] as const,
  corporateList: (query: object) => ["billing", "corporates", query] as const,
};

// Any change to a bill or to money moves the lists, accounts and the day's collection too.
function invalidateMoney(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of [billingKeys.bills, billingKeys.payments, billingKeys.accounts, billingKeys.services, billingKeys.collections]) {
    queryClient.invalidateQueries({ queryKey: key });
  }
}

function useBillMutation<V>(send: (vars: V, idempotencyKey: string) => Promise<BillDetail>) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (vars: V) => send(vars, idem.keyFor(vars)),
    meta: { invalidates: [billingKeys.bills, billingKeys.payments, billingKeys.accounts] },
    onSuccess: (bill) => {
      idem.reset();
      queryClient.setQueryData(billingKeys.bill(bill.id), bill);
      invalidateMoney(queryClient);
    },
  });
}

// ---- Bills ----

export function useBills(query: BillsQuery, enabled = true) {
  return useQuery({ queryKey: billingKeys.billList(query), queryFn: () => billingApi.listBills(query), placeholderData: keepPreviousData, enabled });
}

export function useBill(id: string) {
  return useQuery({ queryKey: billingKeys.bill(id), queryFn: () => billingApi.getBill(id) });
}

export function usePayment(id: string) {
  return useQuery({ queryKey: [...billingKeys.payments, "one", id], queryFn: () => billingApi.getPayment(id) });
}

export function useCreateBill() {
  return useBillMutation((body: BillBody & { patientId: string }, key) => billingApi.createBill(body, key));
}

export function useUpdateBill(id: string) {
  return useBillMutation((body: BillBody & { version: number }) => billingApi.updateBill(id, body));
}

export function useFinaliseBill(id: string) {
  return useBillMutation((version: number, key) => billingApi.finaliseBill(id, version, key));
}

export function useCancelBill(id: string) {
  return useBillMutation((body: { version: number; reason: string }, key) => billingApi.cancelBill(id, body, key));
}

// ---- Payments ----

export function usePayments(query: PaymentsQuery, enabled = true) {
  return useQuery({ queryKey: billingKeys.paymentList(query), queryFn: () => billingApi.listPayments(query), placeholderData: keepPreviousData, enabled });
}

export function useRecordPayment() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: PaymentBody) => billingApi.recordPayment(body, idem.keyFor(body)),
    onSuccess: (payment) => {
      idem.reset();
      if (payment.bill) queryClient.invalidateQueries({ queryKey: billingKeys.bill(payment.bill.id) });
      invalidateMoney(queryClient);
    },
  });
}

// ---- A patient's account ----

export function usePatientAccount(patientId: string, enabled = true) {
  return useQuery({ queryKey: billingKeys.account(patientId), queryFn: () => billingApi.getPatientAccount(patientId), enabled: enabled && patientId !== "" });
}

export function usePatientServices(patientId: string, page: number) {
  return useQuery({
    queryKey: billingKeys.patientServices(patientId, page),
    queryFn: () => billingApi.listPatientServices(patientId, { page, pageSize: 25 }),
    placeholderData: keepPreviousData,
  });
}

export function useCollections(date: string) {
  return useQuery({ queryKey: billingKeys.collectionsOn(date), queryFn: () => billingApi.getCollections(date), enabled: date !== "" });
}

// ---- Tariffs, corporate clients and credit notes ----

export function useTariffs(query: { page: number; pageSize: number; search?: string; active?: "true" | "false" }) {
  return useQuery({ queryKey: billingKeys.tariffList(query), queryFn: () => billingApi.listTariffs(query), placeholderData: keepPreviousData, ...CACHE.master });
}

export function useTariff(id: string) {
  return useQuery({ queryKey: billingKeys.tariff(id), queryFn: () => billingApi.getTariff(id), enabled: id !== "", ...CACHE.master });
}

export function usePatientTariff(patientId: string) {
  return useQuery({ queryKey: billingKeys.patientTariff(patientId), queryFn: () => billingApi.tariffForPatient(patientId), enabled: patientId !== "", ...CACHE.master });
}

export function useCreateTariff() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: TariffBody) => billingApi.createTariff(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: billingKeys.tariffs });
      queryClient.invalidateQueries({ queryKey: billingKeys.patientTariffs });
    },
  });
}

export function useUpdateTariff() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: Parameters<typeof billingApi.updateTariff>[1] & { id: string }) => billingApi.updateTariff(id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: billingKeys.tariffs });
      queryClient.invalidateQueries({ queryKey: billingKeys.patientTariffs });
    },
  });
}

export function useSetTariffRates() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; rates: TariffRate[]; version: number }) => billingApi.setTariffRates(id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: billingKeys.tariffs });
      queryClient.invalidateQueries({ queryKey: billingKeys.patientTariffs });
          },
  });
}

export function useCorporates(query: { page: number; pageSize: number; search?: string; active?: "true" | "false" }) {
  return useQuery({ queryKey: billingKeys.corporateList(query), queryFn: () => billingApi.listCorporates(query), placeholderData: keepPreviousData, ...CACHE.master });
}

export function useSaveCorporate() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, version, ...body }: CorporateBody & { id?: string; version?: number }) =>
      id ? billingApi.updateCorporate(id, { ...body, version: version! }) : billingApi.createCorporate(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: billingKeys.corporates });
      queryClient.invalidateQueries({ queryKey: billingKeys.tariffs });
    },
  });
}

export function useIssueCreditNote() {
  return useBillMutationAfter((vars: { billId: string; amountMinor: number; reason: string; version: number }, key) =>
    billingApi.issueCreditNote(vars.billId, { amountMinor: vars.amountMinor, reason: vars.reason, version: vars.version }, key),
  );
}

// Like useBillMutation, for calls that return something other than the bill: refetch everything.
function useBillMutationAfter<V, R>(send: (vars: V, idempotencyKey: string) => Promise<R>) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (vars: V) => send(vars, idem.keyFor(vars)),
    meta: { invalidates: [billingKeys.bills, billingKeys.accounts] },
    onSuccess: () => {
      idem.reset();
      invalidateMoney(queryClient);
    },
  });
}
