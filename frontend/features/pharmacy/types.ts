import type { Tone } from "@/shared/components/status-pill";

export type Gender = "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";

export interface PharmacyOverview {
  totalMedicines: number;
  lowStockCount: number;
  nearExpiryCount: number;
  expiredCount: number;
  totalStockValueMinor: number;
  todaySalesCount: number;
  todaySalesMinor: number;
}

export interface PharmacyMedicineSummary {
  id: string;
  code: string;
  name: string;
  genericName?: string | null;
  category?: string | null;
  form: string;
  strength?: string | null;
  unit: string;
  priceMinor: number;
  taxPercent: number;
  reorderLevel: number;
  quantityOnHand: number;
  isActive: boolean;
  // Controlled-drug schedule; null when not controlled.
  schedule?: DrugSchedule | null;
  batchesCount: number;
}

export interface PharmacyBatchSummary {
  id: string;
  medicineId: string;
  medicineName: string;
  medicineCode: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitCostMinor: number;
  mrpMinor: number;
  receivedAt: string;
  isExpired: boolean;
  isNearExpiry: boolean;
}

export interface PharmacyBatchDetail {
  id: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitCostMinor: number;
  mrpMinor: number;
  receivedAt: string;
  isExpired?: boolean;
  isNearExpiry?: boolean;
}

export interface PharmacyMedicineDetail extends PharmacyMedicineSummary {
  version: number;
  batches: PharmacyBatchDetail[];
}

export interface PharmacyPurchaseSummary {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierInvoiceNumber?: string | null;
  invoiceDate?: string | null;
  receivedAt: string;
  totalMinor: number;
  lineCount: number;
}

export interface PharmacyPurchaseLineDetail {
  id: string;
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitCostMinor: number;
  mrpMinor: number;
  lineTotalMinor: number;
}

export interface PharmacyPurchaseDetail extends PharmacyPurchaseSummary {
  note?: string | null;
  lines: PharmacyPurchaseLineDetail[];
}

export interface PharmacyAdjustmentDetail {
  id: string;
  adjustmentNumber: string;
  medicineId: string;
  medicineName: string;
  batchId?: string | null;
  kind: string;
  reason: string;
  quantityChange: number;
  note?: string | null;
  witnessId?: string | null;
  createdAt: string;
}

export type PrescriptionDispenseStatus = "PENDING" | "PARTIALLY_DISPENSED" | "DISPENSED";

export const PRESCRIPTION_STATUS_INFO: Record<PrescriptionDispenseStatus, { label: string; tone: Tone }> = {
  PENDING: { label: "Waiting", tone: "warning" },
  PARTIALLY_DISPENSED: { label: "Partly dispensed", tone: "primary" },
  DISPENSED: { label: "Dispensed", tone: "success" },
};

export interface PharmacyPrescriptionSummary {
  visitId: string;
  visitNumber: string;
  patientId: string;
  patientName: string;
  uhid: string;
  doctorId: string;
  doctorName: string;
  completedAt: string;
  itemCount: number;
  status: PrescriptionDispenseStatus;
}

export interface PharmacyPrescriptionItemDetail {
  id: string;
  medicine: string;
  medicineId?: string | null;
  dose: string;
  frequency: string;
  duration: string;
  instructions?: string | null;
  availableStock: number;
  availableBatches: PharmacyBatchSummary[];
}

export interface PharmacyPrescriptionDetail {
  visitId: string;
  visitNumber: string;
  patientId: string;
  patientName: string;
  uhid: string;
  gender: Gender;
  age: string;
  allergies: string[];
  doctorId: string;
  doctorName: string;
  completedAt: string;
  diagnosis?: string | null;
  items: PharmacyPrescriptionItemDetail[];
}

export interface PharmacySaleLineDetail {
  id: string;
  medicineId: string;
  medicineName: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  returnedQuantity: number;
  unitPriceMinor: number;
  taxPercent: number;
  taxMinor: number;
  totalMinor: number;
  substitutionReason?: string | null;
}

export interface PharmacySaleSummary {
  id: string;
  saleNumber: string;
  patientId?: string | null;
  patientName?: string | null;
  uhid?: string | null;
  prescriptionId?: string | null;
  billId?: string | null;
  status: string;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  itemCount: number;
  createdAt: string;
}

export interface PharmacySaleDetail extends PharmacySaleSummary {
  note?: string | null;
  billNumber?: string | null;
  lines: PharmacySaleLineDetail[];
}

export interface PharmacyReturnLineDetail {
  id: string;
  medicineId: string;
  medicineName: string;
  batchId: string;
  batchNumber: string;
  quantity: number;
  refundMinor: number;
}

export interface PharmacyReturnDetail {
  id: string;
  returnNumber: string;
  saleId?: string | null;
  patientId?: string | null;
  totalMinor: number;
  reason: string;
  // CASHIER: paid out through billing. RUNNING_BILL: taken off an admitted patient's running bill.
  refundTo: "CASHIER" | "RUNNING_BILL";
  createdAt: string;
  lines: PharmacyReturnLineDetail[];
}

// ---- Request bodies (CreatePharmacy*Input / Dispense*Input in openapi.yaml) ----
// Lines carry no price: the API prices each one from the medicine master.

export interface DispenseItemBody {
  prescriptionItemId?: string | null;
  medicineId: string;
  batchId: string;
  quantity: number;
  // Required when the medicine differs from the prescribed one.
  substitutionReason?: string | null;
}

export interface DispenseBody {
  visitId: string;
  patientId: string;
  note?: string | null;
  // Required when a medicine matches the patient's recorded allergy (API: ALLERGY_WARNING).
  allergyOverrideReason?: string | null;
  // Required when a line is a scheduled medicine (API: PRESCRIBER_REQUIRED).
  prescriberName?: string | null;
  prescriberRegistrationNumber?: string | null;
  items: DispenseItemBody[];
}

export interface SaleItemBody {
  medicineId: string;
  batchId: string;
  quantity: number;
}

export interface SaleBody {
  patientId?: string | null;
  note?: string | null;
  allergyOverrideReason?: string | null;
  prescriberName?: string | null;
  prescriberRegistrationNumber?: string | null;
  items: SaleItemBody[];
}

export interface ReturnItemBody {
  // The sale line returned against, so two lines of one batch keep their own limits.
  saleLineId?: string | null;
  medicineId: string;
  batchId: string;
  quantity: number;
}

export interface ReturnBody {
  saleId: string;
  reason: string;
  items: ReturnItemBody[];
}

// details.allergyWarnings of a 422 ALLERGY_WARNING.
export interface AllergyWarning {
  medicineId: string;
  medicine: string;
  allergens: string[];
}

export interface MedicineBody {
  code: string;
  name: string;
  genericName: string | null;
  category: string | null;
  form: string;
  strength: string | null;
  unit: string;
  priceMinor: number;
  taxPercent: number;
  reorderLevel: number;
  schedule?: DrugSchedule | null;
}

export type MedicineUpdateBody = Partial<Omit<MedicineBody, "code">> & { version: number; isActive?: boolean };

export interface PurchaseLineBody {
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitCostMinor: number;
  mrpMinor: number;
}

export interface PurchaseBody {
  supplierId: string;
  supplierInvoiceNumber: string | null;
  invoiceDate: string | null;
  note: string | null;
  lines: PurchaseLineBody[];
}

export interface AdjustmentBody {
  medicineId: string;
  batchId?: string | null;
  kind: "ADD" | "REMOVE" | "COUNT" | "WRITE_OFF_EXPIRED" | "WASTAGE";
  reason: string;
  quantityChange: number;
  note?: string | null;
  // Required for WASTAGE: another staff user.
  witnessId?: string | null;
}

// A supplier from the store's list, as the purchase form needs it.
export interface SupplierOption {
  id: string;
  name: string;
}

// ---- List queries ----

interface ListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface MedicinesQuery extends ListQuery {
  category?: string;
  isActive?: boolean;
  lowStock?: boolean;
}

export interface BatchesQuery extends ListQuery {
  medicineId?: string;
  expiringDays?: number;
  expired?: boolean;
  inStock?: boolean;
}

export interface PurchasesQuery extends ListQuery {
  supplierId?: string;
}

export interface PrescriptionsQuery extends ListQuery {
  doctorId?: string;
  date?: string;
}

export interface SalesQuery extends ListQuery {
  patientId?: string;
  from?: string;
  to?: string;
}

// ---- Ward indents (PharmacyIndent* in openapi.yaml) ----
// A ward asks for an admitted patient's medicines; the pharmacist dispenses them onto the
// admission's running bill. Ward returns are made against the indent's sale.

export type PharmacyIndentStatus = "REQUESTED" | "DISPENSED" | "CANCELLED";

export const INDENT_STATUS: Record<PharmacyIndentStatus, { label: string; tone: "info" | "success" | "neutral" }> = {
  REQUESTED: { label: "Waiting", tone: "info" },
  DISPENSED: { label: "Dispensed", tone: "success" },
  CANCELLED: { label: "Withdrawn", tone: "neutral" },
};

export interface PharmacyIndentSummary {
  id: string;
  indentNumber: string;
  status: PharmacyIndentStatus;
  admissionId: string;
  admissionNumber: string;
  patientId: string;
  patientName: string;
  uhid: string;
  wardName: string;
  bedCode: string;
  lineCount: number;
  requestedByName?: string | null;
  createdAt: string;
  dispensedAt?: string | null;
}

export interface PharmacyIndentLineDetail {
  id: string;
  medicineId: string;
  medicineName: string;
  medicineCode: string;
  genericName?: string | null;
  form: string;
  strength?: string | null;
  unit: string;
  quantity: number;
  dispensedQuantity: number;
  returnedQuantity: number;
  // In stock and not expired now.
  availableQuantity: number;
  unitPriceMinor: number;
  taxPercent: number;
  note?: string | null;
}

export interface PharmacyIndentDetail extends PharmacyIndentSummary {
  note?: string | null;
  allergies: string[];
  dispensedByName?: string | null;
  cancelledAt?: string | null;
  cancelledByName?: string | null;
  cancelReason?: string | null;
  saleId?: string | null;
  saleNumber?: string | null;
  totalMinor?: number | null;
  version: number;
  lines: PharmacyIndentLineDetail[];
}

export interface PharmacyIndentAdmission {
  admissionId: string;
  admissionNumber: string;
  patientId: string;
  patientName: string;
  uhid: string;
  wardName: string;
  bedCode: string;
  status: "ADMITTED" | "DISCHARGED";
  allergies: string[];
}

export interface PharmacyIndentMedicine {
  id: string;
  code: string;
  name: string;
  genericName?: string | null;
  form: string;
  strength?: string | null;
  unit: string;
  quantityOnHand: number;
}

export interface CreateIndentBody {
  admissionId: string;
  note?: string | null;
  lines: { medicineId: string; quantity: number; note?: string | null }[];
}

export interface DispenseIndentBody {
  version: number;
  note?: string | null;
  allergyOverrideReason?: string | null;
  prescriberName?: string | null;
  prescriberRegistrationNumber?: string | null;
  items: { indentLineId: string; quantity: number }[];
}

export interface CancelIndentBody {
  version: number;
  reason: string;
}

export interface IndentsQuery extends ListQuery {
  status?: PharmacyIndentStatus;
  admissionId?: string;
  sort?: string;
}

// ---- Pharmacy extras (wave 4) ----

export type DrugSchedule = "H" | "H1" | "X" | "NDPS";
export const DRUG_SCHEDULES: DrugSchedule[] = ["H", "H1", "X", "NDPS"];

export type RegisterEntryType = "PURCHASE" | "DISPENSE" | "SALE" | "RETURN" | "ADJUSTMENT" | "WASTAGE" | "SUPPLIER_RETURN";

export const REGISTER_ENTRY_LABEL: Record<RegisterEntryType, string> = {
  PURCHASE: "Received",
  DISPENSE: "Dispensed",
  SALE: "Sold",
  RETURN: "Patient return",
  ADJUSTMENT: "Adjustment",
  WASTAGE: "Wastage",
  SUPPLIER_RETURN: "Returned to supplier",
};

export interface PharmacyRegisterEntry {
  id: string;
  createdAt: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  strength?: string | null;
  schedule: DrugSchedule;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  entryType: RegisterEntryType;
  quantity: number;
  batchBalanceAfter: number;
  referenceId: string;
  referenceNumber: string;
  patientId?: string | null;
  patientName?: string | null;
  uhid?: string | null;
  prescriberName?: string | null;
  prescriberRegistrationNumber?: string | null;
  witnessName?: string | null;
  recordedByName?: string | null;
  note?: string | null;
}

export interface RegisterQuery extends ListQuery {
  medicineId?: string;
  from?: string;
  to?: string;
}

export type SupplierReturnStatus = "DRAFT" | "SENT" | "CREDITED";

export const SUPPLIER_RETURN_STATUS: Record<SupplierReturnStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  SENT: { label: "Sent, awaiting credit", tone: "warning" },
  CREDITED: { label: "Credited", tone: "success" },
};

export interface PharmacySupplierReturnSummary {
  id: string;
  returnNumber: string;
  supplierId: string;
  supplierName: string;
  status: SupplierReturnStatus;
  reason: string;
  totalMinor: number;
  creditAmountMinor?: number | null;
  lineCount: number;
  createdAt: string;
  sentAt?: string | null;
  creditedAt?: string | null;
}

export interface PharmacySupplierReturnLine {
  id: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitCostMinor: number;
  lineTotalMinor: number;
}

export interface PharmacySupplierReturnDetail extends PharmacySupplierReturnSummary {
  note?: string | null;
  creditNoteNumber?: string | null;
  createdByName?: string | null;
  sentByName?: string | null;
  creditedByName?: string | null;
  version: number;
  lines: PharmacySupplierReturnLine[];
}

export interface SupplierReturnsQuery extends ListQuery {
  status?: SupplierReturnStatus;
  supplierId?: string;
  sort?: string;
}

export interface CreateSupplierReturnBody {
  supplierId: string;
  reason: string;
  note?: string | null;
  lines: { batchId: string; quantity: number }[];
}

export interface CreditSupplierReturnBody {
  version: number;
  creditAmountMinor: number;
  creditNoteNumber?: string | null;
}

export interface PharmacyExpiryRow {
  id: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  schedule?: DrugSchedule | null;
  batchNumber: string;
  expiryDate: string;
  daysToExpiry: number;
  quantity: number;
  unitCostMinor: number;
  costValueMinor: number;
  isExpired: boolean;
}

export interface PharmacyExpiryReport {
  data: PharmacyExpiryRow[];
  meta: { page: number; pageSize: number; total: number };
  summary: { days: 30 | 60 | 90; until: string; costValueMinor: number; expiredCostValueMinor: number };
}

export interface PharmacySubstitute {
  id: string;
  code: string;
  name: string;
  genericName?: string | null;
  strength?: string | null;
  form: string;
  unit: string;
  priceMinor: number;
  taxPercent: number;
  schedule?: DrugSchedule | null;
  availableStock: number;
  firstBatchId?: string | null;
}

export interface WitnessOption {
  id: string;
  fullName: string;
}
