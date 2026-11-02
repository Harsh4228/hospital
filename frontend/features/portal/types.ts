// Response types of the portal module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).

export type LinkStatus = "ACTIVE" | "EXPIRED" | "REVOKED" | "LOCKED";

export interface PortalLink {
  id: string;
  status: LinkStatus;
  expiresAt: string;
  lastOpenedAt: string | null;
  openCount: number;
  createdAt: string;
  createdBy: { id: string; name: string | null } | null;
  revokedAt: string | null;
}

export interface NewPortalLink extends PortalLink {
  token: string;
}

type PaymentMode = "CASH" | "CARD" | "UPI" | "BANK_TRANSFER" | "ADVANCE";

export interface PortalView {
  hospital: { name: string; timezone: string; currency: string };
  patient: { fullName: string; mrn: string };
  account: {
    billedMinor: number;
    paidMinor: number;
    dueMinor: number;
    depositBalanceMinor: number;
    draftBills: number;
    unpaidBills: number;
    lastPaymentAt: string | null;
  };
  bills: {
    id: string;
    billNumber: string | null;
    finalisedAt: string | null;
    totalMinor: number;
    paidMinor: number;
    dueMinor: number;
    items: { name: string; quantity: number; totalMinor: number }[];
  }[];
  payments: {
    receiptNumber: string;
    kind: "PAYMENT" | "DEPOSIT" | "REFUND";
    mode: PaymentMode;
    amountMinor: number;
    receivedAt: string;
    billNumber: string | null;
  }[];
  appointments: {
    date: string;
    time: string | null;
    doctorName: string | null;
    tokenNumber: number;
    status: "BOOKED" | "CHECKED_IN" | "IN_CONSULTATION" | "COMPLETED" | "NO_SHOW" | "CANCELLED";
  }[];
  linkExpiresAt: string;
}
