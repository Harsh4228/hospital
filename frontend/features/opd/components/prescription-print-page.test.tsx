import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { opdApi } from "../api/opd-api";
import { FIXTURE_COMPLETED_VISIT } from "../test-fixtures";
import { PrescriptionPrintPage } from "./prescription-print-page";

const hospital = { id: "h1", name: "City Hospital", legalName: null, logoUrl: "/api/v1/public/hospital/logo/logo-1.png", addressLine1: null, addressLine2: null, city: null, state: null, postalCode: null, phone: null, email: null, website: null, taxNumber: null, registrationNumber: null };
vi.mock("@/features/settings", () => ({ useHospital: () => ({ isPending: false, isError: false, data: hospital }) }));

describe("PrescriptionPrintPage", () => {
  it("prints the hospital header with its logo", async () => {
    vi.spyOn(opdApi, "get").mockResolvedValue(FIXTURE_COMPLETED_VISIT);
    const { container } = renderWithApp(<PrescriptionPrintPage visitId={FIXTURE_COMPLETED_VISIT.id} />, { permissions: ["opd.visits.read"] });

    expect(await screen.findByRole("heading", { name: "City Hospital" })).toBeInTheDocument();
    expect(container.querySelector("img")).toHaveAttribute("src", hospital.logoUrl);
  });
});
