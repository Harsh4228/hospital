import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { ipdApi } from "../api/ipd-api";
import { admission, stayBill } from "../test-fixtures";
import { DischargePanel } from "./discharge-panel";

const clearer = ["ipd.read", "ipd.discharge.clear"];

function setup(bill = stayBill(), adm = admission(), permissions = clearer) {
  vi.spyOn(ipdApi, "getRunningBill").mockResolvedValue({ data: bill });
  renderWithApp(<DischargePanel admission={adm} />, { permissions });
  return userEvent.setup();
}

describe("DischargePanel", () => {
  it("shows the balance after the deposit and refuses to clear without a reason", async () => {
    const user = setup();
    const discharge = vi.spyOn(ipdApi, "discharge");

    expect(await screen.findByText("₹1,500.00 is still unpaid")).toBeInTheDocument();
    expect(screen.getByText("Deposit to be used").nextSibling).toHaveTextContent("₹3,000.00");
    await user.click(screen.getByRole("button", { name: "Discharge patient" }));

    expect(await screen.findByText("Give the reason for clearing the patient with a balance unpaid")).toBeInTheDocument();
    expect(discharge).not.toHaveBeenCalled();
  });

  it("clears an unpaid balance with the reason and the admission version", async () => {
    const user = setup();
    const discharge = vi.spyOn(ipdApi, "discharge").mockResolvedValue({ data: admission({ status: "DISCHARGED" }) });

    await user.type(await screen.findByLabelText(/Reason to clear with a balance unpaid/), "Insurance claim pending");
    await user.click(screen.getByRole("button", { name: "Discharge patient" }));

    expect(discharge).toHaveBeenCalledWith("adm-1", { version: 3, unpaidReason: "Insurance claim pending" }, expect.any(String));
  });

  it("discharges a paid stay without asking for a reason", async () => {
    const user = setup(stayBill({ billStatus: "FINAL", billNumber: "BILL-1", paidMinor: 450000, balanceDueMinor: 0 }));
    const discharge = vi.spyOn(ipdApi, "discharge").mockResolvedValue({ data: admission({ status: "DISCHARGED" }) });

    expect(await screen.findByText("Paid in full")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Reason to clear/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Discharge patient" }));

    expect(discharge).toHaveBeenCalledWith("adm-1", { version: 3, unpaidReason: null }, expect.any(String));
  });

  it("asks for a reason when the API finds a balance the screen did not show", async () => {
    const user = setup(stayBill({ balanceDueMinor: 0, depositAppliedMinor: 450000 }));
    vi.spyOn(ipdApi, "discharge").mockRejectedValue(
      new ApiError(422, { code: "UNPAID_BALANCE", message: "₹200.00 is still unpaid on BILL-1.", details: { dueMinor: 20000 } }),
    );

    await user.click(await screen.findByRole("button", { name: "Discharge patient" }));

    expect(await screen.findByText("₹200.00 is still unpaid")).toBeInTheDocument();
    expect(screen.getByLabelText(/Reason to clear with a balance unpaid/)).toBeInTheDocument();
  });

  it("makes the final bill with the admission version", async () => {
    const user = setup();
    const finalise = vi.spyOn(ipdApi, "finaliseBill").mockResolvedValue({ data: stayBill({ billStatus: "FINAL", billNumber: "BILL-1" }) });
    await user.click(await screen.findByRole("button", { name: "Make final bill" }));
    expect(finalise).toHaveBeenCalledWith("adm-1", 3, expect.any(String));
  });

  it("needs the signed summary before the final bill or discharge", async () => {
    setup(stayBill(), admission({ dischargeSummary: undefined }));
    expect(await screen.findByText("Sign the discharge summary first")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make final bill" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Discharge patient" })).toBeDisabled();
  });

  it("shows the bill but no clearance to someone without ipd.discharge.clear", async () => {
    setup(stayBill(), admission(), ["ipd.read"]);
    expect(await screen.findByText("Balance due")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Discharge patient" })).not.toBeInTheDocument();
  });

  it("shows a discharged stay with the recorded clearance reason", () => {
    setup(stayBill(), admission({ status: "DISCHARGED", dischargedAt: "2026-11-05T08:00:00.000Z", dischargeReason: "Insurance claim pending" }));
    expect(screen.getByText("Cleared with a balance unpaid: Insurance claim pending")).toBeInTheDocument();
  });
});
