// Test data for the billing feature's tests, shaped like the API's responses.
import type { BillDetail, PatientAccount, Payment } from "./types";

export const patient = { id: "patient-1", mrn: "MRN-2026-000001", fullName: "Asha Rao" };

export function payment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: "pay-1",
    receiptNumber: "RCPT-26-27-000001",
    kind: "PAYMENT",
    mode: "CASH",
    amountMinor: 20000,
    reference: null,
    note: null,
    patient,
    bill: { id: "bill-1", billNumber: "BILL-26-27-00001" },
    receivedAt: "2026-10-30T04:11:00Z",
    receivedBy: { id: "user-1", name: "Ravi Kumar" },
    ...overrides,
  };
}

export function bill(overrides: Partial<BillDetail> = {}): BillDetail {
  return {
    id: "bill-1",
    billNumber: "BILL-26-27-00001",
    status: "FINAL",
    source: "MANUAL",
    patient,
    subtotalMinor: 70000,
    discountMinor: 0,
    taxMinor: 3600,
    totalMinor: 73600,
    paidMinor: 20000,
    dueMinor: 53600,
    patientDueMinor: 53600,
    creditedMinor: 0,
    payer: { kind: "SELF", name: null, corporateId: null, shareMinor: 0 },
    tariff: null,
    itemCount: 2,
    createdAt: "2026-10-30T04:00:00Z",
    finalisedAt: "2026-10-30T04:05:00Z",
    version: 3,
    note: null,
    discountReason: null,
    tariffOverrideReason: null,
    discountApprovedBy: null,
    createdBy: { id: "user-1", name: "Ravi Kumar" },
    finalisedBy: { id: "user-1", name: "Ravi Kumar" },
    cancelledAt: null,
    cancelledBy: null,
    cancelReason: null,
    items: [
      { id: "line-1", serviceId: "svc-1", code: "CONS", name: "Consultation", category: "CONSULTATION", quantity: 1, unitPriceMinor: 50000, discountMinor: 0, taxName: null, taxRateBasisPoints: 0, taxMinor: 0, totalMinor: 50000 },
      { id: "line-2", serviceId: "svc-2", code: "DRESS", name: "Dressing", category: "PROCEDURE", hsnSac: "999312", quantity: 1, unitPriceMinor: 20000, discountMinor: 0, taxName: "GST 18%", taxRateBasisPoints: 1800, taxMinor: 3600, totalMinor: 23600 },
    ],
    payments: [payment()],
    ...overrides,
  };
}

export function account(overrides: Partial<PatientAccount> = {}): PatientAccount {
  return { billedMinor: 73600, paidMinor: 20000, dueMinor: 53600, depositBalanceMinor: 0, draftBills: 0, unpaidBills: 1, lastPaymentAt: "2026-10-30T04:11:00Z", ...overrides };
}
