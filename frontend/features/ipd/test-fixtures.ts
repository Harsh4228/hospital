import type { IpdAdmissionDetail, IpdRunningBillDetail } from "./types";

export function admission(over: Partial<IpdAdmissionDetail> = {}): IpdAdmissionDetail {
  return {
    id: "adm-1",
    admissionNumber: "IPD-000001",
    patientId: "pat-1",
    patientName: "Asha Patel",
    uhid: "MRN-2026-000001",
    admittingDoctorId: "doc-1",
    admittingDoctorName: "Dr. Rao",
    bedId: "bed-1",
    bedCode: "G-01",
    wardName: "General",
    roomName: "R1",
    status: "ADMITTED",
    reason: "Pneumonia",
    admittedAt: "2026-11-01T05:00:00.000Z",
    dischargedAt: null,
    dischargeReason: null,
    billId: "bill-1",
    version: 3,
    dischargeSummary: {
      id: "sum-1",
      admissionId: "adm-1",
      finalDiagnosis: "Community-acquired pneumonia",
      treatmentGiven: "IV antibiotics",
      conditionAtDischarge: "Stable",
      followUpAdvice: null,
      medicinesAdvice: null,
      signedBy: "doc-1",
      signedByName: "Dr. Rao",
      signedAt: "2026-11-05T05:00:00.000Z",
    },
    ...over,
  };
}

export function stayBill(over: Partial<IpdRunningBillDetail> = {}): IpdRunningBillDetail {
  return {
    admissionId: "adm-1",
    patientId: "pat-1",
    admissionVersion: 3,
    billId: "bill-1",
    billNumber: null,
    billStatus: "DRAFT",
    items: [{ id: "i1", code: "CBC", name: "Complete blood count", category: "LAB_TEST", quantity: 1, unitPriceMinor: 50000, totalMinor: 50000 }],
    itemsTotalMinor: 50000,
    roomCharges: [
      { bedCode: "G-01", bedType: "GENERAL", wardName: "General", from: "2026-11-01", to: "2026-11-04", days: 4, dailyRateMinor: 100000, taxPercent: 0, tariffMissing: false, amountMinor: 400000 },
    ],
    roomChargesTotalMinor: 400000,
    estimatedTotalMinor: 450000,
    paidMinor: 0,
    depositBalanceMinor: 300000,
    depositAppliedMinor: 300000,
    balanceDueMinor: 150000,
    ...over,
  };
}
