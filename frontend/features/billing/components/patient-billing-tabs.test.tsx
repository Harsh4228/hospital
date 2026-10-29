import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { billingApi } from "../api/billing-api";
import { account, bill, payment } from "../test-fixtures";
import { PatientBillingTab, PatientServicesTab } from "./patient-billing-tabs";

const page = <T,>(data: T[]) => ({ data, meta: { page: 1, pageSize: 10, total: data.length } });

function setup(permissions: string[], acc = account()) {
  vi.spyOn(billingApi, "getPatientAccount").mockResolvedValue(acc);
  vi.spyOn(billingApi, "listBills").mockResolvedValue(page([bill()]));
  vi.spyOn(billingApi, "listPayments").mockResolvedValue(page([payment(), payment({ id: "pay-2", receiptNumber: "RCPT-26-27-000002", kind: "DEPOSIT", bill: null, amountMinor: 100000 })]));
  renderWithApp(<PatientBillingTab patientId="patient-1" />, { permissions });
  return userEvent.setup();
}

describe("PatientBillingTab", () => {
  it("shows what is due, paid and held, with every bill and receipt", async () => {
    setup(["billing.read"]);
    expect(await screen.findByText("₹536.00")).toBeInTheDocument();
    expect(screen.getByText("1 bill not fully paid")).toBeInTheDocument();
    const bills = screen.getByRole("table", { name: "Bills of this patient" });
    expect(await within(bills).findByRole("link", { name: "BILL-26-27-00001" })).toHaveAttribute("href", "/billing/bill-1");
    const receipts = screen.getByRole("table", { name: "Receipts of this patient" });
    expect(within(receipts).getByText("Deposit", { selector: "span.text-ink-muted" })).toBeInTheDocument();
    expect(billingApi.listBills).toHaveBeenCalledWith(expect.objectContaining({ patientId: "patient-1" }));
    // Read-only staff see no money actions.
    expect(screen.queryByRole("link", { name: /New bill/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Take deposit/ })).not.toBeInTheDocument();
  });

  it("starts a bill for this patient and takes a deposit", async () => {
    const user = setup(["billing.read", "billing.bills.create", "billing.payments.record"]);
    expect(await screen.findByRole("link", { name: /New bill/ })).toHaveAttribute("href", "/billing/new?patientId=patient-1");
    const record = vi.spyOn(billingApi, "recordPayment").mockResolvedValue(payment({ kind: "DEPOSIT", bill: null }));
    await user.click(screen.getByRole("button", { name: /Take deposit/ }));
    const dialog = screen.getByRole("dialog", { name: "Take an advance deposit" });
    // Deposits are real money: no "from deposit" option.
    expect(within(dialog).queryByRole("option", { name: /deposit/i })).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Amount/), "1000");
    await user.click(within(dialog).getByRole("button", { name: "Take deposit" }));
    await vi.waitFor(() => expect(record).toHaveBeenCalledWith(expect.objectContaining({ kind: "DEPOSIT", billId: null, amountMinor: 100000 }), expect.any(String)));
  });

  it("offers a deposit refund only when there is a deposit and the permission", async () => {
    setup(["billing.read", "billing.refunds.create"], account({ depositBalanceMinor: 50000 }));
    expect(await screen.findByRole("button", { name: /Refund deposit/ })).toBeInTheDocument();
  });
});

describe("PatientServicesTab", () => {
  it("lists services from the patient's bills, with the bill each is on", async () => {
    vi.spyOn(billingApi, "listPatientServices").mockResolvedValue({
      data: [
        { id: "line-2", bill: { id: "bill-2", billNumber: null, status: "DRAFT" }, code: "XRAY", name: "Chest X-ray", category: "IMAGING", quantity: 1, totalMinor: 60000, at: "2026-10-30T05:00:00Z" },
        { id: "line-1", bill: { id: "bill-1", billNumber: "BILL-26-27-00001", status: "FINAL" }, code: "CONS", name: "Consultation", category: "CONSULTATION", quantity: 1, totalMinor: 50000, at: "2026-10-30T04:00:00Z" },
      ],
      meta: { page: 1, pageSize: 25, total: 2 },
    });
    renderWithApp(<PatientServicesTab patientId="patient-1" />, { permissions: ["billing.read"] });
    const row = await screen.findByRole("row", { name: /Chest X-ray/ });
    expect(within(row).getByText("Imaging")).toBeInTheDocument();
    expect(within(row).getByText("Draft", { selector: "span.font-mono" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Consultation/ })).toHaveTextContent("BILL-26-27-00001");
  });
});
