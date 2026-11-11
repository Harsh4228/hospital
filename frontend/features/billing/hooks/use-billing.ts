"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { billingApi } from "../api/billing-api";
import type { BillBody, PaymentBody } from "../schemas/billing-schemas";
import type { BillDetail, BillsQuery, PaymentsQuery } from "../types";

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
