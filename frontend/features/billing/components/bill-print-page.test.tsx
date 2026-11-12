import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { billingApi } from "../api/billing-api";
import { bill, payment } from "../test-fixtures";
import { BillPrintPage } from "./bill-print-page";
import { ReceiptPrintPage } from "./receipt-print-page";

const hospital = {
  id: "h1",
  name: "City Hospital",
  legalName: null,
  logoUrl: "/api/v1/public/hospital/logo/0193f7c2-6a1e-7b3d-9c4f-2e8a5d1b7c90.png",
  addressLine1: "1 MG Road",
  addressLine2: null,
  city: "Pune",
  state: "Maharashtra",
  postalCode: "411001",
  phone: "9876543210",
  email: null,
  website: null,
  taxNumber: "27AAAAA0000A1Z5",
  registrationNumber: "MH-REG-123",
};
vi.mock("@/features/settings", () => ({ useHospital: () => ({ isPending: false, isError: false, data: hospital }) }));

describe("BillPrintPage", () => {
  it("prints the hospital header, the lines with taxable value and the GST summary split into CGST and SGST", async () => {
    vi.spyOn(billingApi, "getBill").mockResolvedValue(bill());
    const { container } = renderWithApp(<BillPrintPage billId="bill-1" />, { permissions: ["billing.read"] });

    expect(await screen.findByRole("heading", { name: "City Hospital" })).toBeInTheDocument();
    expect(screen.getByText("GSTIN: 27AAAAA0000A1Z5")).toBeInTheDocument();
    expect(screen.getByText("Reg: MH-REG-123")).toBeInTheDocument();
    expect(container.querySelector("img")).toHaveAttribute("src", hospital.logoUrl);
    expect(screen.getAllByText("Tax invoice").length).toBeGreaterThan(0);

    const lines = screen.getByRole("table", { name: "Services billed" });
    const dressing = within(lines).getByRole("row", { name: /Dressing/ });
    expect(within(dressing).getByText("18%")).toBeInTheDocument();
    expect(within(dressing).getAllByText("₹200.00").length).toBe(2); // rate and taxable value
    expect(within(dressing).getByText("₹36.00")).toBeInTheDocument();
    expect(within(dressing).getByText("999312")).toBeInTheDocument(); // HSN/SAC

    const gst = screen.getByRole("table", { name: "GST summary" });
    const eighteen = within(gst).getByRole("row", { name: /^18%/ });
    expect(within(eighteen).getAllByText("₹18.00")).toHaveLength(2);
    expect(within(eighteen).getAllByText(/@ 9%/)).toHaveLength(2);
    const nil = within(gst).getByRole("row", { name: /^Nil/ });
    expect(within(nil).getByText("₹500.00")).toBeInTheDocument();
    const total = within(gst).getByRole("row", { name: /^Total/ });
    expect(within(total).getByText("₹700.00")).toBeInTheDocument();
    expect(within(total).getByText("₹36.00")).toBeInTheDocument();

    const totals = screen.getByLabelText("Bill totals");
    expect(within(totals).getByText("₹736.00")).toBeInTheDocument();
    expect(within(totals).getByText("₹536.00")).toBeInTheDocument(); // balance due
    expect(screen.getByText("Rupees Seven Hundred Thirty Six only")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Receipts" })).getByText("RCPT-26-27-000001")).toBeInTheDocument();
  });

  it("does not print a draft bill", async () => {
    vi.spyOn(billingApi, "getBill").mockResolvedValue(bill({ status: "DRAFT", billNumber: null }));
    renderWithApp(<BillPrintPage billId="bill-1" />, { permissions: ["billing.read"] });
    expect(await screen.findByText("Draft bills are not printed")).toBeInTheDocument();
  });

  it("calls a bill with no tax a bill of supply", async () => {
    const b = bill();
    vi.spyOn(billingApi, "getBill").mockResolvedValue(bill({ items: [b.items[0]!], taxMinor: 0, subtotalMinor: 50000, totalMinor: 50000 }));
    renderWithApp(<BillPrintPage billId="bill-1" />, { permissions: ["billing.read"] });
    expect((await screen.findAllByText("Bill of supply")).length).toBeGreaterThan(0);
  });
});

describe("ReceiptPrintPage", () => {
  it("prints the receipt with the amount in figures and words", async () => {
    vi.spyOn(billingApi, "getPayment").mockResolvedValue(payment({ mode: "UPI", reference: "UPI-778899" }));
    renderWithApp(<ReceiptPrintPage paymentId="pay-1" />, { permissions: ["billing.read"] });
    expect((await screen.findAllByText("Payment receipt")).length).toBeGreaterThan(0);
    expect(screen.getByText("RCPT-26-27-000001")).toBeInTheDocument();
    expect(screen.getByText("BILL-26-27-00001")).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toHaveTextContent("₹200.00");
    expect(screen.getByText("Rupees Two Hundred only")).toBeInTheDocument();
    expect(screen.getByText("UPI · UPI-778899")).toBeInTheDocument();
  });
});
