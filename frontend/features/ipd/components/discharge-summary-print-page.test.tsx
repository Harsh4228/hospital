import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { ipdApi } from "../api/ipd-api";
import { admission } from "../test-fixtures";
import { DischargeSummaryPrintPage } from "./discharge-summary-print-page";

const hospital = { id: "h1", name: "City Hospital", legalName: null, logoUrl: "/api/v1/public/hospital/logo/logo-1.png", addressLine1: null, addressLine2: null, city: null, state: null, postalCode: null, phone: null, email: null, website: null, taxNumber: null, registrationNumber: null };
vi.mock("@/features/settings", () => ({ useHospital: () => ({ isPending: false, isError: false, data: hospital }) }));

describe("DischargeSummaryPrintPage", () => {
  it("prints the signed summary under the hospital header with its logo", async () => {
    vi.spyOn(ipdApi, "getAdmission").mockResolvedValue({ data: admission() });
    const { container } = renderWithApp(<DischargeSummaryPrintPage id="adm-1" />, { permissions: ["ipd.read"] });

    expect(await screen.findByRole("heading", { name: "City Hospital" })).toBeInTheDocument();
    expect(container.querySelector("img")).toHaveAttribute("src", hospital.logoUrl);
    expect(screen.getByText("Community-acquired pneumonia")).toBeInTheDocument();
  });

  it("prints nothing before the doctor signs", async () => {
    vi.spyOn(ipdApi, "getAdmission").mockResolvedValue({ data: admission({ dischargeSummary: undefined }) });
    renderWithApp(<DischargeSummaryPrintPage id="adm-1" />, { permissions: ["ipd.read"] });

    expect(await screen.findByText("The discharge summary is not signed yet")).toBeInTheDocument();
  });
});
