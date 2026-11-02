import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { portalApi } from "../api/portal-api";
import type { PortalView } from "../types";
import { PortalPage } from "./portal-page";

const TOKEN = "t".repeat(43);
const ended = new ApiError(401, { code: "PORTAL_SESSION_ENDED", message: "Your view has closed.", details: null });

const view: PortalView = {
  hospital: { name: "City Hospital", timezone: "Asia/Kolkata", currency: "INR" },
  patient: { fullName: "Asha Rao", mrn: "MRN-2026-000001" },
  account: { billedMinor: 73600, paidMinor: 20000, dueMinor: 53600, depositBalanceMinor: 0, draftBills: 0, unpaidBills: 1, lastPaymentAt: null },
  bills: [{ id: "bill-1", billNumber: "BILL-26-27-00001", finalisedAt: "2026-10-30T04:05:00Z", totalMinor: 73600, paidMinor: 20000, dueMinor: 53600, items: [{ name: "Consultation", quantity: 1, totalMinor: 50000 }] }],
  payments: [{ receiptNumber: "RCPT-26-27-000001", kind: "PAYMENT", mode: "UPI", amountMinor: 20000, receivedAt: "2026-10-30T04:11:00Z", billNumber: "BILL-26-27-00001" }],
  appointments: [{ date: "2026-11-02", time: "09:15", doctorName: "Dr Meera Iyer", tokenNumber: 2, status: "BOOKED" }],
  linkExpiresAt: "2026-11-06T04:00:00Z",
};

describe("PortalPage", () => {
  it("asks the patient to confirm who they are, then shows their records", async () => {
    vi.spyOn(portalApi, "me").mockRejectedValueOnce(ended).mockResolvedValue(view);
    const verify = vi.spyOn(portalApi, "verify").mockResolvedValue({ firstName: "Asha" });
    renderWithApp(<PortalPage token={TOKEN} />);

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/date of birth/), "1984-03-14");
    await user.type(screen.getByLabelText(/Last 4 digits/), "3210");
    await user.click(screen.getByRole("button", { name: "Show my records" }));

    expect(verify).toHaveBeenCalledWith({ token: TOKEN, dateOfBirth: "1984-03-14", phoneLast4: "3210" });
    expect(await screen.findByRole("heading", { name: "Asha Rao" })).toBeInTheDocument();
    expect(screen.getByText("₹536.00 to pay")).toBeInTheDocument();
    expect(screen.getByText("RCPT-26-27-000001")).toBeInTheDocument();
    expect(screen.getByText(/with Dr Meera Iyer/)).toBeInTheDocument();
  });

  it("says when the details do not match, and when the link has ended", async () => {
    vi.spyOn(portalApi, "me").mockRejectedValue(ended);
    const verify = vi
      .spyOn(portalApi, "verify")
      .mockRejectedValueOnce(new ApiError(401, { code: "DETAILS_DO_NOT_MATCH", message: "The date of birth or phone digits do not match our records.", details: null }))
      .mockRejectedValueOnce(new ApiError(423, { code: "LINK_LOCKED", message: "This link is locked.", details: null }));
    renderWithApp(<PortalPage token={TOKEN} />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/date of birth/), "1990-01-01");
    await user.type(screen.getByLabelText(/Last 4 digits/), "0000");
    await user.click(screen.getByRole("button", { name: "Show my records" }));
    expect(await screen.findByText("The date of birth or phone digits do not match our records.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show my records" }));
    expect(await screen.findByText("This link cannot be opened")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show my records" })).toBeDisabled();
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it("refuses a short phone number before asking the server", async () => {
    vi.spyOn(portalApi, "me").mockRejectedValue(ended);
    const verify = vi.spyOn(portalApi, "verify");
    renderWithApp(<PortalPage token={TOKEN} />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/date of birth/), "1984-03-14");
    await user.type(screen.getByLabelText(/Last 4 digits/), "32");
    await user.click(screen.getByRole("button", { name: "Show my records" }));
    expect(await screen.findByText("Enter the last 4 digits of your phone number")).toBeInTheDocument();
    expect(verify).not.toHaveBeenCalled();
  });
});
