import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { billingApi } from "../api/billing-api";
import { account, bill, payment } from "../test-fixtures";
import { BillDetailPage } from "./bill-detail-page";

const cashier = ["billing.read", "billing.bills.create", "billing.payments.record"];

function setup(b = bill(), permissions = cashier, acc = account()) {
  vi.spyOn(billingApi, "getBill").mockResolvedValue(b);
  vi.spyOn(billingApi, "getPatientAccount").mockResolvedValue(acc);
  renderWithApp(<BillDetailPage billId={b.id} />, { permissions });
  return userEvent.setup();
}

describe("BillDetailPage", () => {
  it("shows a final bill with its lines, what is due and its receipts", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "BILL-26-27-00001" })).toBeInTheDocument();
    expect(screen.getByText("₹536.00 due")).toBeInTheDocument();
    const lines = screen.getByRole("table", { name: "Services on the bill" });
    expect(within(lines).getByText("₹36.00 (18%)")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Receipts on this bill" })).getByText("RCPT-26-27-000001")).toBeInTheDocument();
    // A cashier cannot refund or cancel a final bill.
    expect(screen.queryByRole("button", { name: "Refund" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel bill" })).not.toBeInTheDocument();
  });

  it("takes a payment for the amount due, with a receipt", async () => {
    const user = setup();
    const record = vi.spyOn(billingApi, "recordPayment").mockResolvedValue(payment({ amountMinor: 53600, mode: "UPI", receiptNumber: "RCPT-26-27-000002" }));
    await user.click(await screen.findByRole("button", { name: "Take payment" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText(/Amount/)).toHaveValue("536.00");
    await user.selectOptions(within(dialog).getByLabelText(/Paid by/), "UPI");
    await user.type(within(dialog).getByLabelText("Reference (optional)"), "UPI-778899");
    await user.click(within(dialog).getByRole("button", { name: "Take payment" }));

    await vi.waitFor(() =>
      expect(record).toHaveBeenCalledWith(
        { patientId: "patient-1", billId: "bill-1", kind: "PAYMENT", mode: "UPI", amountMinor: 53600, reference: "UPI-778899", note: null },
        expect.any(String),
      ),
    );
  });

  it("will not take more than is due", async () => {
    const user = setup();
    const record = vi.spyOn(billingApi, "recordPayment");
    await user.click(await screen.findByRole("button", { name: "Take payment" }));
    const amount = within(screen.getByRole("dialog")).getByLabelText(/Amount/);
    await user.clear(amount);
    await user.type(amount, "600");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Take payment" }));
    expect(await screen.findByText("At most ₹536.00")).toBeInTheDocument();
    expect(record).not.toHaveBeenCalled();
  });

  it("offers paying from the deposit only when the patient has one", async () => {
    const user = setup(bill(), cashier, account({ depositBalanceMinor: 10000 }));
    await user.click(await screen.findByRole("button", { name: "Take payment" }));
    expect(within(screen.getByRole("dialog")).getByRole("option", { name: "From deposit (₹100.00)" })).toBeInTheDocument();
  });

  it("asks for approval before finalising a discounted draft", async () => {
    setup(bill({ status: "DRAFT", billNumber: null, discountMinor: 5000, discountReason: "Staff family", paidMinor: 0, dueMinor: 0, payments: [] }));
    expect(await screen.findByText("Discount needs approval")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Finalise bill" })).toBeDisabled();
  });

  it("finalises a draft for someone who approves discounts", async () => {
    const draft = bill({ status: "DRAFT", billNumber: null, discountMinor: 5000, discountReason: "Staff family", paidMinor: 0, dueMinor: 0, payments: [] });
    const user = setup(draft, [...cashier, "billing.discount.approve"]);
    const finalise = vi.spyOn(billingApi, "finaliseBill").mockResolvedValue(bill());
    await user.click(await screen.findByRole("button", { name: "Finalise bill" }));
    await vi.waitFor(() => expect(finalise).toHaveBeenCalledWith("bill-1", 3, expect.any(String)));
  });

  it("will not finalise while changes on screen are not saved", async () => {
    const draft = bill({ status: "DRAFT", billNumber: null, discountMinor: 0, discountReason: null, paidMinor: 0, dueMinor: 0, payments: [] });
    const user = setup(draft, [...cashier, "billing.discount.approve"]);
    const finalise = vi.spyOn(billingApi, "finaliseBill");
    const finaliseButton = await screen.findByRole("button", { name: "Finalise bill" });
    expect(finaliseButton).toBeEnabled();

    // A discount typed but not saved: finalising now would lock the bill without it.
    await user.type(screen.getAllByLabelText(/Discount/)[0]!, "50");
    expect(finaliseButton).toBeDisabled();
    expect(screen.getByText("Save your changes before finalising.")).toBeInTheDocument();
    await user.click(finaliseButton);
    expect(finalise).not.toHaveBeenCalled();
  });

  it("shows where the bill came from, and leaves an inpatient running bill to discharge", async () => {
    const manager = [...cashier, "billing.discount.approve", "billing.bills.cancel"];
    setup(bill({ source: "IPD", status: "DRAFT", billNumber: null, paidMinor: 0, dueMinor: 0, payments: [] }), manager);
    expect(await screen.findByText("Inpatient stay")).toBeInTheDocument();
    expect(screen.getByText("Running bill of an inpatient stay")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Finalise bill" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel bill" })).not.toBeInTheDocument();
  });

  it("lets a manager refund, and cancel only once nothing is paid", async () => {
    const manager = [...cashier, "billing.refunds.create", "billing.bills.cancel"];
    setup(bill(), manager);
    expect(await screen.findByRole("button", { name: "Refund" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel bill" })).not.toBeInTheDocument();
  });
});
