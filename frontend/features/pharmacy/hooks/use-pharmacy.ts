"use client";

import { keepPreviousData, skipToken, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { pharmacyApi } from "../api/pharmacy-api";
import type {
  AdjustmentBody,
  CancelIndentBody,
  CreateIndentBody,
  DispenseIndentBody,
  IndentsQuery,
  BatchesQuery,
  DispenseBody,
  MedicineBody,
  MedicinesQuery,
  MedicineUpdateBody,
  PharmacyMedicineDetail,
  PrescriptionsQuery,
  PurchaseBody,
  PurchasesQuery,
  ReturnBody,
  SaleBody,
  SalesQuery,
  CreateSupplierReturnBody,
  CreditSupplierReturnBody,
  RegisterQuery,
  SupplierReturnsQuery,
} from "../types";

export const pharmacyKeys = {
  all: ["pharmacy"] as const,
  overview: ["pharmacy", "overview"] as const,
  medicines: ["pharmacy", "medicines"] as const,
  medicineList: (query: MedicinesQuery) => ["pharmacy", "medicines", "list", query] as const,
  medicine: (id: string) => ["pharmacy", "medicines", id] as const,
  batches: (query: BatchesQuery) => ["pharmacy", "batches", query] as const,
  purchases: (query: PurchasesQuery) => ["pharmacy", "purchases", query] as const,
  suppliers: (search: string) => ["pharmacy", "suppliers", search] as const,
  prescriptions: (query: PrescriptionsQuery) => ["pharmacy", "prescriptions", query] as const,
  prescription: (visitId: string) => ["pharmacy", "prescription", visitId] as const,
  sales: (query: SalesQuery) => ["pharmacy", "sales", query] as const,
  sale: (id: string) => ["pharmacy", "sale", id] as const,
  indents: (query: IndentsQuery) => ["pharmacy", "indents", query] as const,
  indent: (id: string) => ["pharmacy", "indent", id] as const,
  indentMedicines: (search: string) => ["pharmacy", "indent-medicines", search] as const,
  indentAdmission: (admissionId: string) => ["pharmacy", "indent-admission", admissionId] as const,
  register: (query: RegisterQuery) => ["pharmacy", "register", query] as const,
  expiry: (days: number, page: number, search?: string, pageSize?: number) => ["pharmacy", "expiry", days, page, search, pageSize] as const,
  substitutes: (medicineId: string) => ["pharmacy", "substitutes", medicineId] as const,
  witnesses: (search: string) => ["pharmacy", "witnesses", search] as const,
  supplierReturns: (query: SupplierReturnsQuery) => ["pharmacy", "supplier-returns", query] as const,
  supplierReturn: (id: string) => ["pharmacy", "supplier-return", id] as const,
};

// Stock and sales move together: a sale or return changes batches, the overview and the patient's
// bill, so a change refreshes all of pharmacy and billing.
function invalidateStock(queryClient: ReturnType<typeof useQueryClient>, money = false) {
  queryClient.invalidateQueries({ queryKey: pharmacyKeys.all });
  if (money) queryClient.invalidateQueries({ queryKey: ["billing"] });
}

export function usePharmacyOverview() {
  return useQuery({ queryKey: pharmacyKeys.overview, queryFn: pharmacyApi.getOverview });
}

export function useMedicines(query: MedicinesQuery) {
  return useQuery({ queryKey: pharmacyKeys.medicineList(query), queryFn: () => pharmacyApi.listMedicines(query), placeholderData: keepPreviousData });
}

export function useMedicine(id: string | undefined) {
  return useQuery({ queryKey: pharmacyKeys.medicine(id ?? ""), queryFn: id ? () => pharmacyApi.getMedicine(id) : skipToken });
}

// Several medicines at once (the lines of a dispense or sale), keyed by id: each line's master
// price, tax, generic name and batches. Ids not loaded yet are missing from the result.
export function useMedicineDetails(ids: string[]): Record<string, PharmacyMedicineDetail> {
  const unique = [...new Set(ids.filter(Boolean))];
  return useQueries({
    queries: unique.map((id) => ({ queryKey: pharmacyKeys.medicine(id), queryFn: () => pharmacyApi.getMedicine(id) })),
    combine: (results) => {
      const byId: Record<string, PharmacyMedicineDetail> = {};
      results.forEach((r) => {
        if (r.data) byId[r.data.id] = r.data;
      });
      return byId;
    },
  });
}

export function useCreateMedicine() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: MedicineBody) => pharmacyApi.createMedicine(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      invalidateStock(queryClient);
    },
  });
}

export function useUpdateMedicine() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: MedicineUpdateBody }) => pharmacyApi.updateMedicine(id, body),
    onSuccess: (medicine) => {
      queryClient.setQueryData(pharmacyKeys.medicine(medicine.id), medicine);
      invalidateStock(queryClient);
    },
  });
}

export function useBatches(query: BatchesQuery) {
  return useQuery({ queryKey: pharmacyKeys.batches(query), queryFn: () => pharmacyApi.listBatches(query), placeholderData: keepPreviousData });
}

export function usePurchases(query: PurchasesQuery) {
  return useQuery({ queryKey: pharmacyKeys.purchases(query), queryFn: () => pharmacyApi.listPurchases(query), placeholderData: keepPreviousData });
}

export function useSuppliers(search: string) {
  return useQuery({ queryKey: pharmacyKeys.suppliers(search), queryFn: () => pharmacyApi.listSuppliers(search), placeholderData: keepPreviousData });
}

export function useCreatePurchase() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: PurchaseBody) => pharmacyApi.createPurchase(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      invalidateStock(queryClient);
    },
  });
}

export function useCreateAdjustment() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: AdjustmentBody) => pharmacyApi.createAdjustment(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      invalidateStock(queryClient);
    },
  });
}

export function usePrescriptions(query: PrescriptionsQuery) {
  return useQuery({ queryKey: pharmacyKeys.prescriptions(query), queryFn: () => pharmacyApi.listPrescriptions(query), placeholderData: keepPreviousData });
}

export function usePrescription(visitId: string | null) {
  return useQuery({ queryKey: pharmacyKeys.prescription(visitId ?? ""), queryFn: visitId ? () => pharmacyApi.getPrescription(visitId) : skipToken });
}

export function useDispense() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: DispenseBody) => pharmacyApi.dispense(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      invalidateStock(queryClient, true);
    },
  });
}

export function useSales(query: SalesQuery) {
  return useQuery({ queryKey: pharmacyKeys.sales(query), queryFn: () => pharmacyApi.listSales(query), placeholderData: keepPreviousData });
}

export function useSale(id: string) {
  return useQuery({ queryKey: pharmacyKeys.sale(id), queryFn: () => pharmacyApi.getSale(id) });
}

export function useCreateSale() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: SaleBody) => pharmacyApi.createSale(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      invalidateStock(queryClient, true);
    },
  });
}

export function useCreateReturn() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: ReturnBody) => pharmacyApi.createReturn(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      invalidateStock(queryClient, true);
    },
  });
}

// ---- Ward indents ----

export function useIndents(query: IndentsQuery) {
  return useQuery({ queryKey: pharmacyKeys.indents(query), queryFn: () => pharmacyApi.listIndents(query), placeholderData: keepPreviousData });
}

export function useIndent(id: string) {
  return useQuery({ queryKey: pharmacyKeys.indent(id), queryFn: () => pharmacyApi.getIndent(id) });
}

export function useIndentMedicines(search: string) {
  return useQuery({ queryKey: pharmacyKeys.indentMedicines(search), queryFn: () => pharmacyApi.listIndentMedicines(search), placeholderData: keepPreviousData });
}

export function useIndentAdmission(admissionId: string) {
  return useQuery({ queryKey: pharmacyKeys.indentAdmission(admissionId), queryFn: () => pharmacyApi.getIndentAdmission(admissionId), enabled: Boolean(admissionId) });
}

export function useCreateIndent() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: CreateIndentBody) => pharmacyApi.createIndent(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      invalidateStock(queryClient);
    },
  });
}

// Dispensing takes stock and adds to the running bill, so the IPD bill view refreshes too.
export function useDispenseIndent(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DispenseIndentBody) => pharmacyApi.dispenseIndent(id, body),
    onSuccess: (indent) => {
      queryClient.setQueryData(pharmacyKeys.indent(id), indent);
      invalidateStock(queryClient, true);
      queryClient.invalidateQueries({ queryKey: ["ipd"] });
    },
  });
}

export function useCancelIndent(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CancelIndentBody) => pharmacyApi.cancelIndent(id, body),
    onSuccess: (indent) => {
      queryClient.setQueryData(pharmacyKeys.indent(id), indent);
      invalidateStock(queryClient);
    },
  });
}

// ---- Wave 4: register, supplier returns, expiry report, substitutes ----

export function useRegister(query: RegisterQuery, enabled = true) {
  return useQuery({ queryKey: pharmacyKeys.register(query), queryFn: () => pharmacyApi.listRegister(query), placeholderData: keepPreviousData, enabled });
}

export function useExpiryReport(days: 30 | 60 | 90, page: number, search?: string, pageSize?: number) {
  return useQuery({
    queryKey: pharmacyKeys.expiry(days, page, search, pageSize),
    queryFn: () => pharmacyApi.expiryReport({ days, page, search, pageSize }),
    placeholderData: keepPreviousData,
  });
}

export function useSubstitutes(medicineId: string | null | undefined) {
  return useQuery({ queryKey: pharmacyKeys.substitutes(medicineId ?? ""), queryFn: medicineId ? () => pharmacyApi.substitutes(medicineId) : skipToken });
}

export function useWitnesses(search: string) {
  return useQuery({ queryKey: pharmacyKeys.witnesses(search), queryFn: () => pharmacyApi.listWitnesses(search), placeholderData: keepPreviousData });
}

export function useSupplierReturns(query: SupplierReturnsQuery) {
  return useQuery({ queryKey: pharmacyKeys.supplierReturns(query), queryFn: () => pharmacyApi.listSupplierReturns(query), placeholderData: keepPreviousData });
}

export function useSupplierReturn(id: string) {
  return useQuery({ queryKey: pharmacyKeys.supplierReturn(id), queryFn: () => pharmacyApi.getSupplierReturn(id) });
}

export function useCreateSupplierReturn() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: CreateSupplierReturnBody) => pharmacyApi.createSupplierReturn(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      invalidateStock(queryClient);
    },
  });
}

export function useSendSupplierReturn(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (version: number) => pharmacyApi.sendSupplierReturn(id, version),
    onSuccess: (ret) => {
      queryClient.setQueryData(pharmacyKeys.supplierReturn(id), ret);
      invalidateStock(queryClient);
    },
  });
}

export function useCreditSupplierReturn(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreditSupplierReturnBody) => pharmacyApi.creditSupplierReturn(id, body),
    onSuccess: (ret) => {
      queryClient.setQueryData(pharmacyKeys.supplierReturn(id), ret);
      invalidateStock(queryClient);
    },
  });
}

// A medicine's loaded batches from the cache (no fetch), for deriving a line's first-expiry batch
// when the form is checked.
export function useCachedBatches() {
  const queryClient = useQueryClient();
  return (medicineId: string) => queryClient.getQueryData<PharmacyMedicineDetail>(pharmacyKeys.medicine(medicineId))?.batches;
}
