import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { BillBody, PaymentBody } from "../schemas/billing-schemas";
import type { BillDetail, BillsQuery, BillSummary, Collections, PatientAccount, Payment, PaymentsQuery, ServiceUsed } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export const billingApi = {
  listBills: (query: BillsQuery) => apiRequest<Page<BillSummary>>("/billing/bills", { query: { ...query } }),
  getBill: (id: string) => apiRequest<{ data: BillDetail }>(`/billing/bills/${id}`).then(unwrap),
  createBill: (body: BillBody & { patientId: string }, idempotencyKey?: string) =>
    apiRequest<{ data: BillDetail }>("/billing/bills", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateBill: (id: string, body: Partial<BillBody> & { version: number }) =>
    apiRequest<{ data: BillDetail }>(`/billing/bills/${id}`, { method: "PATCH", body }).then(unwrap),
  finaliseBill: (id: string, version: number, idempotencyKey?: string) =>
    apiRequest<{ data: BillDetail }>(`/billing/bills/${id}/finalise`, { method: "POST", body: { version }, idempotencyKey }).then(unwrap),
  cancelBill: (id: string, body: { version: number; reason: string }, idempotencyKey?: string) =>
    apiRequest<{ data: BillDetail }>(`/billing/bills/${id}/cancel`, { method: "POST", body, idempotencyKey }).then(unwrap),

  getPayment: (id: string) => apiRequest<{ data: Payment }>(`/billing/payments/${id}`).then(unwrap),
  listPayments: (query: PaymentsQuery) => apiRequest<Page<Payment>>("/billing/payments", { query: { ...query } }),
  recordPayment: (body: PaymentBody, idempotencyKey?: string) =>
    apiRequest<{ data: Payment }>("/billing/payments", { method: "POST", body, idempotencyKey }).then(unwrap),

  getPatientAccount: (patientId: string) => apiRequest<{ data: PatientAccount }>(`/billing/patients/${patientId}/account`).then(unwrap),
  listPatientServices: (patientId: string, query: { page: number; pageSize: number }) =>
    apiRequest<Page<ServiceUsed>>(`/billing/patients/${patientId}/services`, { query: { ...query } }),
  getCollections: (date: string) => apiRequest<{ data: Collections }>("/billing/collections", { query: { date } }).then(unwrap),
};
