import type { Tone } from "@/shared/components/status-pill";

export const LAB_SAMPLE_TYPES = [
  "BLOOD",
  "SERUM",
  "PLASMA",
  "URINE",
  "STOOL",
  "CSF",
  "SWAB",
  "SPUTUM",
  "OTHER",
] as const;
export type LabSampleType = (typeof LAB_SAMPLE_TYPES)[number];
export const LAB_SAMPLE_TYPE_LABELS: Record<LabSampleType, string> = {
  BLOOD: "Blood",
  SERUM: "Serum",
  PLASMA: "Plasma",
  URINE: "Urine",
  STOOL: "Stool",
  CSF: "CSF",
  SWAB: "Swab",
  SPUTUM: "Sputum",
  OTHER: "Other",
};
export const LAB_SOURCE_LABELS: Record<string, string> = { OPD: "OPD visit", IPD: "Inpatient", EMERGENCY: "Emergency", WALK_IN: "Walk-in" };

export const LAB_ORDER_STATUSES = [
  "ORDERED",
  "COLLECTED",
  "RESULT_ENTERED",
  "VERIFIED",
  "CANCELLED",
] as const;
export type LabOrderStatus = (typeof LAB_ORDER_STATUSES)[number];

export const LAB_ORDER_STATUS_INFO: Record<LabOrderStatus, { label: string; tone: Tone }> = {
  ORDERED: { label: "Ordered", tone: "neutral" },
  COLLECTED: { label: "Sample collected", tone: "primary" },
  RESULT_ENTERED: { label: "Results entered", tone: "warning" },
  VERIFIED: { label: "Verified", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export type LabOrderSource = "OPD" | "IPD" | "WALK_IN";

export const LAB_RESULT_FLAGS = ["NORMAL", "L", "H", "LL", "HH"] as const;
export type LabResultFlag = (typeof LAB_RESULT_FLAGS)[number];

export const LAB_FLAG_INFO: Record<LabResultFlag, { label: string; tone: Tone; isCritical: boolean }> = {
  NORMAL: { label: "Normal", tone: "neutral", isCritical: false },
  L: { label: "Low", tone: "warning", isCritical: false },
  H: { label: "High", tone: "warning", isCritical: false },
  LL: { label: "Critically low", tone: "critical", isCritical: true },
  HH: { label: "Critically high", tone: "critical", isCritical: true },
};

export interface LabTestRange {
  id: string;
  gender: "ANY" | "MALE" | "FEMALE";
  minAgeMonths: number;
  maxAgeMonths: number;
  normalLow?: number | null;
  normalHigh?: number | null;
  criticalLow?: number | null;
  criticalHigh?: number | null;
}

export interface LabTestParameter {
  id: string;
  name: string;
  unit?: string | null;
  decimalPlaces: number;
  defaultNormalLow?: number | null;
  defaultNormalHigh?: number | null;
  defaultCriticalLow?: number | null;
  defaultCriticalHigh?: number | null;
  position: number;
  ranges: LabTestRange[];
}

export interface LabTestSummary {
  id: string;
  serviceId: string;
  code: string;
  name: string;
  category: string;
  basePrice: number;
  sampleType: LabSampleType;
  turnaroundHours?: number | null;
  isActive: boolean;
  parameterCount: number;
}

export interface LabTestDetail extends LabTestSummary {
  version: number;
  parameters: LabTestParameter[];
}

export interface LabResultDetail {
  id: string;
  orderItemId: string;
  parameterId: string;
  parameterName: string;
  value: string;
  numericValue?: number | null;
  unit?: string | null;
  referenceRange?: string | null;
  flag?: LabResultFlag | null;
  notes?: string | null;
  isCorrected: boolean;
  correctionReason?: string | null;
  previousValue?: string | null;
  enteredAt: string;
  enteredBy?: { id: string; name: string } | null;
}

export interface LabSampleDetail {
  id: string;
  sampleNumber: string;
  sampleType: LabSampleType;
  collectedAt: string;
  collectedBy?: { id: string; name: string } | null;
}

export interface LabOrderItemDetail {
  id: string;
  testId: string;
  serviceId: string;
  testName: string;
  sampleId?: string | null;
  sampleNumber?: string | null;
  status: LabOrderStatus;
  /** Set when the test came from a package; the package is what was billed. */
  packageId?: string | null;
  packageName?: string | null;
  /** Set once the test was sent to an outside lab. */
  outsource?: LabOutsourceDetail | null;
  results: LabResultDetail[];
}

export interface LabOutsourceDetail {
  labName: string;
  sentAt: string;
  sentBy?: { id: string; name: string } | null;
  expectedAt?: string | null;
  reference?: string | null;
  receivedAt?: string | null;
  receivedBy?: { id: string; name: string } | null;
  overdue: boolean;
}

export interface LabPackageTestSummary {
  testId: string;
  code: string;
  name: string;
  sampleType: LabSampleType;
  priceMinor: number;
  isActive: boolean;
}

/** A test package / panel. Code, name and the one package price come from its service. */
export interface LabPackage {
  id: string;
  serviceId: string;
  code: string;
  name: string;
  priceMinor: number;
  /** What the tests would cost one by one. */
  testsTotalMinor: number;
  description?: string | null;
  isActive: boolean;
  testCount: number;
  version: number;
  tests: LabPackageTestSummary[];
}

export interface LabPackagesQuery {
  page: number;
  pageSize: number;
  search?: string;
  isActive?: boolean;
}

export type LabOutsourceFilter = "OUTSOURCED" | "OVERDUE";

export interface LabOrderSummary {
  id: string;
  orderNumber: string;
  patientId: string;
  patientName: string;
  uhid: string;
  orderingDoctorId?: string | null;
  orderingDoctorName?: string | null;
  source: LabOrderSource;
  sourceId?: string | null;
  status: LabOrderStatus;
  createdAt: string;
  verifiedAt?: string | null;
  billId?: string | null;
  itemCount: number;
  hasAbnormal: boolean;
  hasCritical: boolean;
  /** Tests on the order that are with an outside lab and not yet received. */
  outsourcedCount: number;
  outsourceOverdue: boolean;
}

export interface LabOrderDetail extends LabOrderSummary {
  version: number;
  patient: {
    gender: "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";
    dateOfBirth: string;
    phone?: string | null;
  };
  cancelReason?: string | null;
  cancelledAt?: string | null;
  items: LabOrderItemDetail[];
  samples: LabSampleDetail[];
}

export interface LabOrdersQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: LabOrderStatus;
  patientId?: string;
  source?: LabOrderSource;
  from?: string;
  to?: string;
  outsource?: LabOutsourceFilter;
}

export interface LabTestsQuery {
  page: number;
  pageSize: number;
  search?: string;
  isActive?: boolean;
  sampleType?: LabSampleType;
}
