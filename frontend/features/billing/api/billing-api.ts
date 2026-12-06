import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { BillBody, PaymentBody } from "../schemas/billing-schemas";
import type { BillDetail, BillsQuery, BillSummary, Collections, Corporate, CreditNote, PatientAccount, PatientTariff, Payment, PaymentsQuery, ServiceUsed, Tariff, TariffDetail, TariffRate } from "../types";

export type TariffBody = Pick<Tariff, "code" | "name" | "payerKind" | "categories" | "payerShareBasisPoints" | "isActive" | "note"> & { corporateId: string | null };
export type CorporateBody = Omit<Corporate, "id" | "version">;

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

  listTariffs: (query: { page: number; pageSize: number; search?: string; active?: "true" | "false" }) => apiRequest<Page<Tariff>>("/billing/tariffs", { query: { ...query } }),
  getTariff: (id: string) => apiRequest<{ data: TariffDetail }>(`/billing/tariffs/${id}`).then(unwrap),
  createTariff: (body: TariffBody, idempotencyKey?: string) => apiRequest<{ data: Tariff }>("/billing/tariffs", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateTariff: (id: string, body: Partial<Omit<TariffBody, "code" | "payerKind" | "corporateId">> & { version: number }) =>
    apiRequest<{ data: Tariff }>(`/billing/tariffs/${id}`, { method: "PATCH", body }).then(unwrap),
  setTariffRates: (id: string, body: { rates: TariffRate[]; version: number }) =>
    apiRequest<{ data: TariffDetail }>(`/billing/tariffs/${id}/rates`, { method: "PUT", body }).then(unwrap),
  tariffForPatient: (patientId: string) => apiRequest<{ data: PatientTariff }>("/billing/tariff-for-patient", { query: { patientId } }).then(unwrap),

  listCorporates: (query: { page: number; pageSize: number; search?: string; active?: "true" | "false" }) => apiRequest<Page<Corporate>>("/billing/corporates", { query: { ...query } }),
  createCorporate: (body: CorporateBody, idempotencyKey?: string) => apiRequest<{ data: Corporate }>("/billing/corporates", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateCorporate: (id: string, body: Partial<Omit<CorporateBody, "code">> & { version: number }) =>
    apiRequest<{ data: Corporate }>(`/billing/corporates/${id}`, { method: "PATCH", body }).then(unwrap),

  issueCreditNote: (billId: string, body: { amountMinor: number; reason: string; version: number }, idempotencyKey?: string) =>
    apiRequest<{ data: CreditNote }>(`/billing/bills/${billId}/credit-notes`, { method: "POST", body, idempotencyKey }).then(unwrap),
  listCreditNotes: (query: { page: number; pageSize: number; billId?: string; patientId?: string }) => apiRequest<Page<CreditNote>>("/billing/credit-notes", { query: { ...query } }),
};
