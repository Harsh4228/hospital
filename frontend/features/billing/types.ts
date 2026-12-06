// Response types of the billing module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export const BILL_STATUSES = ["DRAFT", "FINAL", "CANCELLED"] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

// Design system tones: still open = info, done = success, inactive = neutral. "Due" is shown
// separately, as warning, because it needs someone to act.
export const BILL_STATUS: Record<BillStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "info" },
  FINAL: { label: "Final", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

// Where the bill was made. An inpatient (IPD) running bill is finalised only at discharge.
export const BILL_SOURCES = ["MANUAL", "OPD", "IPD", "PHARMACY"] as const;
export type BillSource = (typeof BILL_SOURCES)[number];
export const BILL_SOURCE_LABELS: Record<BillSource, string> = { MANUAL: "Billing desk", OPD: "OPD visit", IPD: "Inpatient stay", PHARMACY: "Pharmacy sale" };

export const PAYMENT_KINDS = ["PAYMENT", "DEPOSIT", "REFUND"] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export const PAYMENT_KIND_LABELS: Record<PaymentKind, string> = { PAYMENT: "Payment", DEPOSIT: "Deposit", REFUND: "Refund" };

// ADVANCE moves money between a bill and the patient's deposit; it is not a way to pay in.
export const MONEY_MODES = ["CASH", "CARD", "UPI", "BANK_TRANSFER", "CHEQUE"] as const;
export const PAYMENT_MODES = [...MONEY_MODES, "ADVANCE"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  CASH: "Cash",
  CARD: "Card",
  UPI: "UPI",
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  ADVANCE: "From deposit",
};

export const SERVICE_CATEGORIES = ["CONSULTATION", "PROCEDURE", "ROOM", "LAB_TEST", "IMAGING", "NURSING", "OTHER"] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];
export const SERVICE_CATEGORY_LABELS: Record<ServiceCategory, string> = {
  CONSULTATION: "Consultation",
  PROCEDURE: "Procedure",
  ROOM: "Room",
  LAB_TEST: "Lab test",
  IMAGING: "Imaging",
  NURSING: "Nursing",
  OTHER: "Other",
};

// A bill line is a service, or medicines the pharmacy sold or dispensed to a ward.
export type BillItemCategory = ServiceCategory | "PHARMACY";
export const BILL_ITEM_CATEGORY_LABELS: Record<BillItemCategory, string> = { ...SERVICE_CATEGORY_LABELS, PHARMACY: "Medicines" };

type Person = { id: string; name: string | null };

export interface PatientRef {
  id: string;
  mrn: string;
  fullName: string;
}

export interface BillItem {
  id: string;
  serviceId: string | null;
  code: string;
  name: string;
  category: BillItemCategory;
  // HSN or SAC code copied from the service, printed on the bill.
  hsnSac?: string | null;
  quantity: number;
  unitPriceMinor: number;
  discountMinor: number;
  taxName: string | null;
  taxRateBasisPoints: number;
  taxMinor: number;
  totalMinor: number;
  // Charged at zero because the bill's package covers it.
  includedInPackage?: boolean;
}

export interface BillSummary {
  id: string;
  billNumber: string | null;
  status: BillStatus;
  source: BillSource;
  patient: PatientRef;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor: number;
  dueMinor: number;
  // What the patient still owes once the payer (company, insurer, scheme) pays its share.
  patientDueMinor: number;
  creditedMinor: number;
  payer: { kind: PayerKind; name: string | null; corporateId: string | null; shareMinor: number };
  tariff: { id: string; name: string } | null;
  itemCount: number;
  createdAt: string;
  finalisedAt: string | null;
  version: number;
}

export interface Payment {
  id: string;
  receiptNumber: string;
  kind: PaymentKind;
  mode: PaymentMode;
  amountMinor: number;
  reference: string | null;
  note: string | null;
  patient: PatientRef;
  bill: { id: string; billNumber: string | null } | null;
  receivedAt: string;
  receivedBy: Person | null;
}

export interface BillDetail extends BillSummary {
  note: string | null;
  discountReason: string | null;
  tariffOverrideReason: string | null;
  discountApprovedBy: Person | null;
  createdBy: Person | null;
  finalisedBy: Person | null;
  cancelledAt: string | null;
  cancelledBy: Person | null;
  cancelReason: string | null;
  items: BillItem[];
  payments: Payment[];
  package?: { id: string; name: string; validUntil: string | null; includes: { serviceId: string; quantity: number }[] } | null;
}

export interface PatientAccount {
  billedMinor: number;
  paidMinor: number;
  dueMinor: number;
  depositBalanceMinor: number;
  draftBills: number;
  unpaidBills: number;
  lastPaymentAt: string | null;
}

export interface ServiceUsed {
  id: string;
  bill: { id: string; billNumber: string | null; status: BillStatus };
  code: string;
  name: string;
  category: BillItemCategory;
  quantity: number;
  totalMinor: number;
  at: string;
}

export interface Collections {
  date: string;
  byMode: { mode: PaymentMode; receivedMinor: number; refundedMinor: number; netMinor: number; count: number }[];
  receivedMinor: number;
  refundedMinor: number;
  netMinor: number;
}

interface ListQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
}

export interface BillsQuery extends ListQuery {
  patientId?: string;
  status?: BillStatus;
  unpaid?: boolean;
  from?: string;
  to?: string;
}

export interface PaymentsQuery extends ListQuery {
  patientId?: string;
  billId?: string;
  kind?: PaymentKind;
  mode?: PaymentMode;
  from?: string;
  to?: string;
}

// ---- Tariffs, corporate clients and credit notes --------------------------------------------------

export const PAYER_KINDS = ["SELF", "CORPORATE", "INSURANCE", "SCHEME"] as const;
export type PayerKind = (typeof PAYER_KINDS)[number];
export const PAYER_KIND_LABELS: Record<PayerKind, string> = {
  SELF: "Patient pays",
  CORPORATE: "Company pays",
  INSURANCE: "Insurance",
  SCHEME: "Government scheme",
};

// Patient categories (patients module), repeated here: features share no code.
export const PATIENT_CATEGORIES = ["GENERAL", "VIP", "STAFF", "CORPORATE", "PMJAY", "CGHS", "ECHS", "OTHER_SCHEME"] as const;
export type PatientCategory = (typeof PATIENT_CATEGORIES)[number];
export const PATIENT_CATEGORY_LABELS: Record<PatientCategory, string> = {
  GENERAL: "General",
  VIP: "VIP",
  STAFF: "Staff",
  CORPORATE: "Corporate",
  PMJAY: "PM-JAY",
  CGHS: "CGHS",
  ECHS: "ECHS",
  OTHER_SCHEME: "Other scheme",
};

export interface Tariff {
  id: string;
  code: string;
  name: string;
  payerKind: PayerKind;
  categories: PatientCategory[];
  corporate: { id: string; name: string | null } | null;
  payerShareBasisPoints: number;
  isActive: boolean;
  note: string | null;
  rateCount: number;
  version: number;
}

export interface TariffRate {
  serviceId: string;
  priceMinor: number;
}

export interface TariffDetail extends Tariff {
  rates: TariffRate[];
}

export interface PatientTariff {
  category: PatientCategory;
  tariff: { id: string; name: string; payerKind: PayerKind; payerName: string | null; payerShareBasisPoints: number; rates: TariffRate[] } | null;
}

export interface Corporate {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  address: string | null;
  creditDays: number;
  creditLimitMinor: number | null;
  isActive: boolean;
  version: number;
}

export interface CreditNote {
  id: string;
  creditNoteNumber: string;
  bill: { id: string; billNumber: string | null };
  patientId: string;
  amountMinor: number;
  reason: string;
  issuedAt: string;
}
