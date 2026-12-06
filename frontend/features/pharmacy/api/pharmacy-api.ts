import type { FieldValues, UseFormSetError } from "react-hook-form";
import { ApiError, apiRequest, type Page } from "@/shared/lib/api-client";
import { applyApiErrors } from "@/shared/lib/forms";
import type {
  AdjustmentBody,
  CancelIndentBody,
  CreateIndentBody,
  DispenseIndentBody,
  IndentsQuery,
  PharmacyIndentAdmission,
  PharmacyIndentDetail,
  PharmacyIndentMedicine,
  PharmacyIndentSummary,
  AllergyWarning,
  BatchesQuery,
  DispenseBody,
  MedicineBody,
  MedicinesQuery,
  MedicineUpdateBody,
  PharmacyAdjustmentDetail,
  PharmacyBatchSummary,
  PharmacyMedicineDetail,
  PharmacyMedicineSummary,
  PharmacyOverview,
  PharmacyPrescriptionDetail,
  PharmacyPrescriptionSummary,
  PharmacyPurchaseDetail,
  PharmacyPurchaseSummary,
  PharmacyReturnDetail,
  PharmacySaleDetail,
  PharmacySaleSummary,
  PrescriptionsQuery,
  PurchaseBody,
  PurchasesQuery,
  ReturnBody,
  SaleBody,
  SalesQuery,
  SupplierOption,
  CreateSupplierReturnBody,
  CreditSupplierReturnBody,
  PharmacyExpiryReport,
  PharmacyRegisterEntry,
  PharmacySubstitute,
  PharmacySupplierReturnDetail,
  PharmacySupplierReturnSummary,
  RegisterQuery,
  SupplierReturnsQuery,
  WitnessOption,
} from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export const pharmacyApi = {
  getOverview: () => apiRequest<{ data: PharmacyOverview }>("/pharmacy/overview").then(unwrap),

  listMedicines: (query: MedicinesQuery) => apiRequest<Page<PharmacyMedicineSummary>>("/pharmacy/medicines", { query: { ...query } }),
  getMedicine: (id: string) => apiRequest<{ data: PharmacyMedicineDetail }>(`/pharmacy/medicines/${id}`).then(unwrap),
  createMedicine: (body: MedicineBody, idempotencyKey?: string) =>
    apiRequest<{ data: PharmacyMedicineDetail }>("/pharmacy/medicines", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateMedicine: (id: string, body: MedicineUpdateBody) =>
    apiRequest<{ data: PharmacyMedicineDetail }>(`/pharmacy/medicines/${id}`, { method: "PATCH", body }).then(unwrap),

  listBatches: (query: BatchesQuery) => apiRequest<Page<PharmacyBatchSummary>>("/pharmacy/batches", { query: { ...query } }),

  listPurchases: (query: PurchasesQuery) => apiRequest<Page<PharmacyPurchaseSummary>>("/pharmacy/purchases", { query: { ...query } }),
  getPurchase: (id: string) => apiRequest<{ data: PharmacyPurchaseDetail }>(`/pharmacy/purchases/${id}`).then(unwrap),
  createPurchase: (body: PurchaseBody, idempotencyKey?: string) =>
    apiRequest<{ data: PharmacyPurchaseDetail }>("/pharmacy/purchases", { method: "POST", body, idempotencyKey }).then(unwrap),
  // Pharmacy buys from the store's supplier list (inventory.read, which the Pharmacist role has).
  // Searched on the server: the store's list can be longer than one page.
  listSuppliers: (search: string) =>
    apiRequest<Page<SupplierOption>>("/inventory/suppliers", { query: { pageSize: 20, isActive: "true", sort: "name", search: search || undefined } }),

  createAdjustment: (body: AdjustmentBody, idempotencyKey?: string) =>
    apiRequest<{ data: PharmacyAdjustmentDetail }>("/pharmacy/adjustments", { method: "POST", body, idempotencyKey }).then(unwrap),

  listPrescriptions: (query: PrescriptionsQuery) =>
    apiRequest<Page<PharmacyPrescriptionSummary>>("/pharmacy/prescriptions", { query: { ...query } }),
  getPrescription: (visitId: string) => apiRequest<{ data: PharmacyPrescriptionDetail }>(`/pharmacy/prescriptions/${visitId}`).then(unwrap),
  dispense: (body: DispenseBody, idempotencyKey?: string) =>
    apiRequest<{ data: PharmacySaleDetail }>("/pharmacy/dispense", { method: "POST", body, idempotencyKey }).then(unwrap),

  listSales: (query: SalesQuery) => apiRequest<Page<PharmacySaleSummary>>("/pharmacy/sales", { query: { ...query } }),
  getSale: (id: string) => apiRequest<{ data: PharmacySaleDetail }>(`/pharmacy/sales/${id}`).then(unwrap),
  createSale: (body: SaleBody, idempotencyKey?: string) =>
    apiRequest<{ data: PharmacySaleDetail }>("/pharmacy/sales", { method: "POST", body, idempotencyKey }).then(unwrap),

  createReturn: (body: ReturnBody, idempotencyKey?: string) =>
    apiRequest<{ data: PharmacyReturnDetail }>("/pharmacy/returns", { method: "POST", body, idempotencyKey }).then(unwrap),

  listIndents: (query: IndentsQuery) => apiRequest<Page<PharmacyIndentSummary>>("/pharmacy/indents", { query: { ...query } }),
  getIndent: (id: string) => apiRequest<{ data: PharmacyIndentDetail }>(`/pharmacy/indents/${id}`).then(unwrap),
  createIndent: (body: CreateIndentBody, idempotencyKey?: string) =>
    apiRequest<{ data: PharmacyIndentDetail }>("/pharmacy/indents", { method: "POST", body, idempotencyKey }).then(unwrap),
  dispenseIndent: (id: string, body: DispenseIndentBody) =>
    apiRequest<{ data: PharmacyIndentDetail }>(`/pharmacy/indents/${id}/dispense`, { method: "POST", body }).then(unwrap),
  cancelIndent: (id: string, body: CancelIndentBody) =>
    apiRequest<{ data: PharmacyIndentDetail }>(`/pharmacy/indents/${id}/cancel`, { method: "POST", body }).then(unwrap),
  // For the ward: active medicines with stock on hand, and the admission with the patient's allergies.
  listIndentMedicines: (search: string) =>
    apiRequest<Page<PharmacyIndentMedicine>>("/pharmacy/indent-medicines", { query: { pageSize: 20, search: search || undefined } }),
  getIndentAdmission: (admissionId: string) =>
    apiRequest<{ data: PharmacyIndentAdmission }>(`/pharmacy/indent-admissions/${admissionId}`).then(unwrap),

  // ---- Wave 4 ----
  listRegister: (query: RegisterQuery) => apiRequest<Page<PharmacyRegisterEntry>>("/pharmacy/register", { query: { ...query } }),
  expiryReport: (query: { days: 30 | 60 | 90; page?: number; pageSize?: number; search?: string }) =>
    apiRequest<PharmacyExpiryReport>("/pharmacy/expiry-report", { query: { ...query, days: String(query.days) } }),
  substitutes: (medicineId: string) => apiRequest<{ data: PharmacySubstitute[] }>(`/pharmacy/medicines/${medicineId}/substitutes`).then(unwrap),
  listWitnesses: (search: string) => apiRequest<{ data: WitnessOption[] }>("/pharmacy/witnesses", { query: { search: search || undefined } }).then(unwrap),
  listSupplierReturns: (query: SupplierReturnsQuery) => apiRequest<Page<PharmacySupplierReturnSummary>>("/pharmacy/supplier-returns", { query: { ...query } }),
  getSupplierReturn: (id: string) => apiRequest<{ data: PharmacySupplierReturnDetail }>(`/pharmacy/supplier-returns/${id}`).then(unwrap),
  createSupplierReturn: (body: CreateSupplierReturnBody, idempotencyKey?: string) =>
    apiRequest<{ data: PharmacySupplierReturnDetail }>("/pharmacy/supplier-returns", { method: "POST", body, idempotencyKey }).then(unwrap),
  sendSupplierReturn: (id: string, version: number) =>
    apiRequest<{ data: PharmacySupplierReturnDetail }>(`/pharmacy/supplier-returns/${id}/send`, { method: "POST", body: { version } }).then(unwrap),
  creditSupplierReturn: (id: string, body: CreditSupplierReturnBody) =>
    apiRequest<{ data: PharmacySupplierReturnDetail }>(`/pharmacy/supplier-returns/${id}/credit`, { method: "POST", body }).then(unwrap),
};

// The medicines and allergens the API matched when it answers 422 ALLERGY_WARNING; null for any
// other error.
export function allergyWarningsOf(error: unknown): AllergyWarning[] | null {
  if (!(error instanceof ApiError) || error.code !== "ALLERGY_WARNING") return null;
  const found = isRecord(error.details) ? error.details.allergyWarnings : undefined;
  return Array.isArray(found) ? found.filter(isAllergyWarning) : [];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function isAllergyWarning(v: unknown): v is AllergyWarning {
  return (
    isRecord(v) &&
    typeof v.medicineId === "string" &&
    typeof v.medicine === "string" &&
    Array.isArray(v.allergens) &&
    v.allergens.every((a) => typeof a === "string")
  );
}

// A title in words for the stock and sale errors the API gives; its message says the rest.
const STOCK_ERROR_TITLES: Record<string, string> = {
  INSUFFICIENT_STOCK: "Not enough stock",
  EXPIRED_BATCH: "Batch has expired",
  INVALID_BATCH: "Wrong batch",
  INVALID_MEDICINE: "Medicine not available",
  SUBSTITUTION_REASON_REQUIRED: "Reason needed for a different medicine",
  RETURN_OVER_SOLD: "More than can be returned",
  NOT_ON_SALE: "Medicine not on this sale",
  OVER_INDENT: "More than the ward asked for",
  INDENT_NOT_OPEN: "Indent already closed",
  ADMISSION_NOT_ACTIVE: "Patient discharged",
  BILL_NOT_DRAFT: "Inpatient bill already final",
  STALE_RECORD: "Changed by someone else",
  PRESCRIBER_REQUIRED: "Prescriber needed for a scheduled drug",
  WITNESS_REQUIRED: "Witness needed",
  WITNESS_SELF: "Witness must be someone else",
  INVALID_WITNESS: "Witness not valid",
  BATCH_REQUIRED: "Choose the batch",
  NOT_NEAR_EXPIRY: "Not near expiry",
  RETURN_NOT_DRAFT: "Return already sent",
  RETURN_NOT_SENT: "Return not sent yet",
  CREDIT_OVER_VALUE: "Credit more than the value",
  INVALID_SUPPLIER: "Supplier not available",
};

export function saleErrorOf(error: unknown): { title: string; message: string } {
  if (!(error instanceof ApiError)) return { title: "Not saved", message: "Something went wrong. Try again." };
  return { title: STOCK_ERROR_TITLES[error.code] ?? "Not saved", message: error.message };
}

// For a form: puts the API's field errors next to their inputs (applyApiErrors) and returns the
// alert for the rest, titled in words; null when every error found its field.
export function formErrorOf<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: readonly string[]): { title: string; message: string } | null {
  const message = applyApiErrors(error, setError, fields);
  return message === null ? null : { title: saleErrorOf(error).title, message };
}
