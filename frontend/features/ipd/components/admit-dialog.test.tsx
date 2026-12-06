import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { patientsApi } from "@/features/patients";
import { renderWithApp } from "@/shared/test/render";
import { ipdApi } from "../api/ipd-api";
import { admission } from "../test-fixtures";
import { AdmitDialog } from "./admit-dialog";

const DOCTOR_USER = "0193f7c2-6a1e-7b3d-9c4f-2e8a5d1b7c91";
vi.mock("@/features/beds", async () => ({
  ...(await vi.importActual<typeof import("@/features/beds")>("@/features/beds")),
  useBeds: () => ({
    isPending: false,
    data: {
      data: [
        { id: "bed-1", code: "G-01", wardName: "General", bedType: "GENERAL", wardGender: null },
        { id: "bed-2", code: "M-01", wardName: "Male ward", bedType: "GENERAL", wardGender: "MALE" },
      ],
    },
  }),
}));
vi.mock("@/features/staff", () => ({
  useStaffList: () => ({
    isPending: false,
    data: {
      data: [
        { id: "staff-1", fullName: "Dr. Meera Rao", specialty: "Medicine", userId: DOCTOR_USER },
        { id: "staff-2", fullName: "Dr. No Login", specialty: null, userId: null },
      ],
    },
  }),
}));

function setup() {
  vi.spyOn(patientsApi, "search").mockResolvedValue({
    data: [{ id: "pat-1", mrn: "MRN-0001", fullName: "Asha Patel", phone: "9876543210" }],
    page: 1,
    pageSize: 8,
    total: 1,
  } as never);
  // The picked patient is a woman.
  vi.spyOn(patientsApi, "get").mockResolvedValue({ id: "pat-1", mrn: "MRN-0001", fullName: "Asha Patel", gender: "FEMALE" } as never);
  const onAdmitted = vi.fn();
  renderWithApp(<AdmitDialog open onClose={vi.fn()} onAdmitted={onAdmitted} />, { permissions: ["ipd.admit", "patients.read", "staff.read"] });
  return { user: userEvent.setup(), onAdmitted };
}

describe("AdmitDialog", () => {
  it("offers doctors with a login, and shows the others greyed out", () => {
    setup();
    const doctor = screen.getByLabelText(/Admitting doctor/);
    expect(screen.getByRole("option", { name: "Dr. Meera Rao (Medicine)" })).toHaveValue(DOCTOR_USER);
    expect(screen.getByRole("option", { name: /No Login.*\(no login\)/ })).toBeDisabled();
    expect(doctor).toBeInTheDocument();
  });

  it("offers only beds in wards that take the patient's gender", async () => {
    const { user } = setup();
    expect(screen.getByRole("option", { name: /M-01/ })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Find the patient"), "Asha");
    await user.click(await screen.findByRole("button", { name: /Asha Patel/ }));
    await vi.waitFor(() => expect(screen.queryByRole("option", { name: /M-01/ })).not.toBeInTheDocument());
    expect(screen.getByRole("option", { name: /G-01/ })).toBeInTheDocument();
  });

  it("needs a patient, doctor, bed and reason", async () => {
    const { user } = setup();
    const admit = vi.spyOn(ipdApi, "admit");

    await user.click(screen.getByRole("button", { name: "Admit patient" }));

    expect(await screen.findByText("Choose the patient")).toBeInTheDocument();
    expect(screen.getByText("Choose the admitting doctor")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Bed/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Give the reason for admission")).toBeInTheDocument();
    expect(admit).not.toHaveBeenCalled();
  });

  it("admits the picked patient with the doctor's user id and the deposit in paise", async () => {
    const { user, onAdmitted } = setup();
    const admit = vi.spyOn(ipdApi, "admit").mockResolvedValue({ data: admission() });

    await user.type(screen.getByLabelText("Find the patient"), "Asha");
    await user.click(await screen.findByRole("button", { name: /Asha Patel/ }));
    await user.selectOptions(screen.getByLabelText(/Admitting doctor/), DOCTOR_USER);
    await user.selectOptions(screen.getByLabelText(/^Bed/), "bed-1");
    await user.type(screen.getByLabelText(/Reason for admission/), "Pneumonia");
    await user.type(screen.getByLabelText(/Advance deposit/), "5000");
    await user.selectOptions(screen.getByLabelText(/Deposit paid by/), "UPI");
    await user.click(screen.getByRole("button", { name: "Admit patient" }));

    expect(admit).toHaveBeenCalledWith(
      {
        patientId: "pat-1",
        admittingDoctorId: DOCTOR_USER,
        bedId: "bed-1",
        reason: "Pneumonia",
        source: "DIRECT",
        depositMinor: 500000,
        depositMode: "UPI",
        sourceVisitId: null,
      },
      expect.any(String),
    );
    expect(onAdmitted).toHaveBeenCalled();
  });
});
