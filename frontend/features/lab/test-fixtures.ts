import type {
  LabOrderDetail,
  LabOrderSummary,
  LabPackage,
  LabTestDetail,
  LabTestSummary,
} from "./types";

export const FIXTURE_LAB_TEST_SUMMARY: LabTestSummary = {
  id: "test-cbc-1",
  serviceId: "svc-cbc-1",
  code: "CBC",
  name: "Complete Blood Count",
  category: "LAB_TEST",
  basePrice: 450,
  sampleType: "BLOOD",
  turnaroundHours: 4,
  isActive: true,
  parameterCount: 1,
};

export const FIXTURE_LAB_TEST_DETAIL: LabTestDetail = {
  ...FIXTURE_LAB_TEST_SUMMARY,
  version: 1,
  parameters: [
    {
      id: "param-hb-1",
      name: "Hemoglobin",
      unit: "g/dL",
      decimalPlaces: 1,
      defaultNormalLow: 12.0,
      defaultNormalHigh: 15.5,
      defaultCriticalLow: 7.0,
      defaultCriticalHigh: 20.0,
      position: 0,
      ranges: [
        {
          id: "rng-1",
          gender: "FEMALE",
          minAgeMonths: 216,
          maxAgeMonths: 1200,
          normalLow: 12.0,
          normalHigh: 15.5,
          criticalLow: 7.0,
          criticalHigh: 20.0,
        },
      ],
    },
  ],
};

export const FIXTURE_LAB_ORDER_SUMMARY: LabOrderSummary = {
  id: "ord-1",
  orderNumber: "LAB-2026-0001",
  patientId: "pat-1",
  patientName: "Aarav Sharma",
  uhid: "MRN-0001",
  orderingDoctorId: "doc-1",
  orderingDoctorName: "Dr. Meera Iyer",
  source: "WALK_IN",
  sourceId: null,
  status: "ORDERED",
  createdAt: "2026-11-09T08:30:00Z",
  verifiedAt: null,
  billId: "bill-1",
  itemCount: 1,
  hasAbnormal: false,
  hasCritical: false,
  outsourcedCount: 0,
  outsourceOverdue: false,
};

export const FIXTURE_LAB_PACKAGE: LabPackage = {
  id: "00000000-0000-4000-8000-0000000000p1",
  serviceId: "00000000-0000-4000-8000-0000000000s9",
  code: "FBC",
  name: "Full Body Checkup",
  priceMinor: 90000,
  testsTotalMinor: 105000,
  description: null,
  isActive: true,
  testCount: 2,
  version: 1,
  tests: [
    { testId: "00000000-0000-4000-8000-0000000000t1", code: "CBC", name: "Complete Blood Count", sampleType: "BLOOD", priceMinor: 45000, isActive: true },
    { testId: "00000000-0000-4000-8000-0000000000t2", code: "LFT", name: "Liver Function Test", sampleType: "SERUM", priceMinor: 60000, isActive: true },
  ],
};

export const FIXTURE_LAB_ORDER_COLLECTED: LabOrderDetail = {
  ...FIXTURE_LAB_ORDER_SUMMARY,
  status: "COLLECTED",
  version: 2,
  patient: {
    gender: "MALE",
    dateOfBirth: "1990-05-15",
    phone: "9876543210",
  },
  cancelReason: null,
  cancelledAt: null,
  samples: [
    {
      id: "smp-1",
      sampleNumber: "SMP-2026-0001",
      sampleType: "BLOOD",
      collectedAt: "2026-11-09T09:00:00Z",
      collectedBy: { id: "tech-1", name: "Ramesh Tech" },
    },
  ],
  items: [
    {
      id: "item-1",
      testId: "test-cbc-1",
      serviceId: "svc-cbc-1",
      testName: "Complete Blood Count",
      sampleId: "smp-1",
      sampleNumber: "SMP-2026-0001",
      status: "COLLECTED",
      results: [],
    },
  ],
};

export const FIXTURE_LAB_ORDER_VERIFIED: LabOrderDetail = {
  ...FIXTURE_LAB_ORDER_COLLECTED,
  status: "VERIFIED",
  version: 3,
  verifiedAt: "2026-11-09T10:15:00Z",
  hasAbnormal: true,
  hasCritical: true,
  items: [
    {
      id: "item-1",
      testId: "test-cbc-1",
      serviceId: "svc-cbc-1",
      testName: "Complete Blood Count",
      sampleId: "smp-1",
      sampleNumber: "SMP-2026-0001",
      status: "VERIFIED",
      results: [
        {
          id: "res-1",
          orderItemId: "item-1",
          parameterId: "param-hb-1",
          parameterName: "Hemoglobin",
          value: "6.8",
          numericValue: 6.8,
          unit: "g/dL",
          referenceRange: "12.0 – 15.5 g/dL",
          flag: "LL",
          notes: null,
          isCorrected: false,
          correctionReason: null,
          enteredAt: "2026-11-09T09:45:00Z",
          enteredBy: { id: "tech-1", name: "Ramesh Tech" },
        },
      ],
    },
  ],
};

