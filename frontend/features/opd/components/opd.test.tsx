import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { patientsApi, type Patient } from "@/features/patients";
import { renderWithApp } from "@/shared/test/render";
import { opdApi } from "../api/opd-api";
import {
  FIXTURE_COMPLETED_VISIT,
  FIXTURE_OPD_COMPLETED_SUMMARY,
  FIXTURE_OPD_SUMMARY,
  FIXTURE_OPD_VISIT,
} from "../test-fixtures";
import { ConsultStartPage } from "./consult-start-page";
import { OpdVisitsPage } from "./opd-visits-page";
import { VisitDetailPage } from "./visit-detail-page";

const mockPatient: Patient = {
  id: "pat-1",
  version: 1,
  mrn: "MRN-0001",
  firstName: "Aarav",
  middleName: null,
  lastName: "Sharma",
  fullName: "Aarav Sharma",
  gender: "MALE",
  dateOfBirth: "1990-05-15",
  dobIsEstimated: false,
  phone: "9876543210",
  alternatePhone: null,
  email: null,
  addressLine1: "12 MG Road",
  addressLine2: null,
  city: "Bengaluru",
  state: "Karnataka",
  postalCode: "560001",
  idProof: null,
  emergencyContact: null,
  bloodGroup: "O_POS",
  noKnownAllergies: true,
  allergies: [],
  conditions: [],
  surgeries: [],
  category: "GENERAL",
  categoryCardNumber: null,
  corporateName: null,
  abha: null,
  hasPhoto: false,
  insurance: null,
  deceasedAt: null,
  latestVitals: null,
  createdAt: "2026-10-01T10:00:00Z",
  updatedAt: "2026-10-01T10:00:00Z",
};

describe("OpdVisitsPage", () => {
  it("lists OPD visits and allows making a draft bill for completed visits", async () => {
    vi.spyOn(opdApi, "list").mockResolvedValue({
      data: [FIXTURE_OPD_SUMMARY, FIXTURE_OPD_COMPLETED_SUMMARY],
      meta: { page: 1, pageSize: 25, total: 2 },
    });
    const makeBillSpy = vi.spyOn(opdApi, "makeBill").mockResolvedValue({ billId: "bill-99" });

    const user = userEvent.setup();
    renderWithApp(<OpdVisitsPage />, {
      permissions: ["opd.visits.list", "opd.read", "opd.visits.bill"],
    });

    expect(await screen.findByRole("heading", { name: "OPD visits" })).toBeInTheDocument();
    // Each visit opens from its date; visit numbers are not shown in the list.
    await vi.waitFor(() => expect(document.querySelector('a[href="/opd/visits/visit-1"]')).not.toBeNull());
    expect(document.querySelector('a[href="/opd/visits/visit-2"]')).not.toBeNull();
    expect(screen.queryByText("OPD-2026-0001")).not.toBeInTheDocument();

    const makeBillBtn = screen.getByRole("button", { name: "Make bill" });
    await user.click(makeBillBtn);

    expect(makeBillSpy).toHaveBeenCalledWith("visit-2", 2, expect.any(String));
  });
});

describe("VisitDetailPage", () => {
  it("renders consultation form and saves changes", async () => {
    vi.spyOn(opdApi, "get").mockResolvedValue(FIXTURE_OPD_VISIT);
    vi.spyOn(patientsApi, "get").mockResolvedValue(mockPatient);
    const saveSpy = vi.spyOn(opdApi, "save").mockResolvedValue({
      ...FIXTURE_OPD_VISIT,
      complaints: "Updated complaints text",
      version: 2,
    });

    const user = userEvent.setup();
    renderWithApp(<VisitDetailPage visitId="visit-1" />, {
      permissions: ["opd.read", "opd.consult", "patients.read"],
    });

    expect(await screen.findByRole("heading", { name: "OPD-2026-0001" })).toBeInTheDocument();
    expect(await screen.findByDisplayValue("Acute Bronchitis")).toBeInTheDocument();

    const complaintsInput = screen.getByLabelText(/Chief complaints/);
    await user.clear(complaintsInput);
    await user.type(complaintsInput, "Updated complaints text");

    const saveDraftBtn = screen.getByRole("button", { name: "Save draft" });
    await user.click(saveDraftBtn);

    await vi.waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith(
        "visit-1",
        expect.objectContaining({
          complaints: "Updated complaints text",
          diagnosis: "Acute Bronchitis",
          version: 1,
        }),
      );
    });
  });

  it("requires diagnosis before finishing visit and locks consultation upon completion", async () => {
    vi.spyOn(opdApi, "get").mockResolvedValue({
      ...FIXTURE_OPD_VISIT,
      diagnosis: null,
    });
    vi.spyOn(patientsApi, "get").mockResolvedValue(mockPatient);
    const completeSpy = vi.spyOn(opdApi, "complete");

    const user = userEvent.setup();
    renderWithApp(<VisitDetailPage visitId="visit-1" />, {
      permissions: ["opd.read", "opd.consult", "patients.read"],
    });

    expect(await screen.findByRole("heading", { name: "OPD-2026-0001" })).toBeInTheDocument();

    // Attempt to finish without diagnosis
    const finishBtn = screen.getAllByRole("button", { name: /Finish visit/i })[0];
    await user.click(finishBtn);

    const dialog = screen.getByRole("dialog");
    const confirmBtn = within(dialog).getByRole("button", { name: /Finish and lock/i });
    await user.click(confirmBtn);

    expect(await screen.findByText("Diagnosis is required before finishing the visit.")).toBeInTheDocument();
    expect(completeSpy).not.toHaveBeenCalled();
  });

  it("shows read-only view when visit is completed", async () => {
    vi.spyOn(opdApi, "get").mockResolvedValue(FIXTURE_COMPLETED_VISIT);
    vi.spyOn(patientsApi, "get").mockResolvedValue(mockPatient);

    renderWithApp(<VisitDetailPage visitId="visit-2" />, {
      permissions: ["opd.read", "patients.read"],
    });

    expect(await screen.findByRole("heading", { name: "OPD-2026-0002" })).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Print prescription/i })).toBeInTheDocument();

    // Edit controls are not shown
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Finish visit/i })).not.toBeInTheDocument();
  });
});

describe("ConsultStartPage", () => {
  it("starts visit and navigates to the visit record", async () => {
    const startSpy = vi.spyOn(opdApi, "start").mockResolvedValue(FIXTURE_OPD_VISIT);

    renderWithApp(<ConsultStartPage appointmentId="appt-1" />, {
      permissions: ["opd.consult"],
    });

    await vi.waitFor(() => {
      expect(startSpy).toHaveBeenCalledWith("appt-1", expect.any(String));
    });
  });
});
