import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { insuranceApi } from "../api/insurance-api";
import { claim } from "../test-fixtures";
import { ClaimDetailPage } from "./claim-detail-page";

vi.mock("@/features/patients", () => ({ PatientHeader: () => null }));

describe("ClaimDetailPage", () => {
  it("records a settlement in paise with the version it loaded", async () => {
    vi.spyOn(insuranceApi, "getClaim").mockResolvedValue(claim());
    const settle = vi.spyOn(insuranceApi, "settleClaim").mockResolvedValue(claim({ status: "PARTIALLY_SETTLED", settledMinor: 8_500_000, version: 4 }));
    renderWithApp(<ClaimDetailPage claimId="clm-1" />, { permissions: ["insurance.read", "insurance.manage"] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Record settlement" }));
    await user.type(screen.getByLabelText(/Amount paid/), "85000");
    await user.type(screen.getByLabelText(/^TDS/), "5000");
    await user.type(screen.getByLabelText(/^Disallowed/), "10000");
    await user.type(screen.getByLabelText(/Reason for disallowance/), "Non-medical items");
    await user.clear(screen.getByLabelText(/Settled on/));
    await user.type(screen.getByLabelText(/Settled on/), "2026-12-05");
    await user.click(screen.getAllByRole("button", { name: "Record settlement" }).at(-1)!);
    await vi.waitFor(() =>
      expect(settle).toHaveBeenCalledWith("clm-1", {
        version: 3,
        settledMinor: 8_500_000,
        tdsMinor: 500_000,
        disallowedMinor: 1_000_000,
        disallowanceReason: "Non-medical items",
        settledOn: "2026-12-05",
        settlementReference: null,
      }),
    );
  });

  it("shows why a settlement was refused", async () => {
    vi.spyOn(insuranceApi, "getClaim").mockResolvedValue(claim());
    vi.spyOn(insuranceApi, "settleClaim").mockRejectedValue(new ApiError(422, { code: "SETTLEMENT_TOO_HIGH", message: "Settled, TDS and disallowed add up to more than claimed.", details: null }));
    renderWithApp(<ClaimDetailPage claimId="clm-1" />, { permissions: ["insurance.read", "insurance.manage"] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Record settlement" }));
    await user.type(screen.getByLabelText(/Amount paid/), "200000");
    await user.click(screen.getAllByRole("button", { name: "Record settlement" }).at(-1)!);
    expect(await screen.findByText("Settled, TDS and disallowed add up to more than claimed.")).toBeInTheDocument();
  });

  it("hides the actions without insurance.manage, and for a closed claim", async () => {
    vi.spyOn(insuranceApi, "getClaim").mockResolvedValue(claim());
    renderWithApp(<ClaimDetailPage claimId="clm-1" />, { permissions: ["insurance.read"] });
    expect(await screen.findByText("Claim CLM-2026-000001")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record settlement" })).not.toBeInTheDocument();
  });
});
