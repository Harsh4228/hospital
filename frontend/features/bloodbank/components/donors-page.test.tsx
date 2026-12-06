import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { bloodbankApi } from "../api/bloodbank-api";
import { donor, unit } from "../test-fixtures";
import { RecordDonationDialog, RegisterDonorDialog } from "./donors-page";

describe("RegisterDonorDialog", () => {
  it("registers a donor with the phone in digits", async () => {
    const registerDonor = vi.spyOn(bloodbankApi, "registerDonor").mockResolvedValue(donor());
    const onClose = vi.fn();
    renderWithApp(<RegisterDonorDialog onClose={onClose} />, { permissions: ["bloodbank.donors.manage"] });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Full name/), "Ravi Kumar");
    await user.type(screen.getByLabelText(/^Phone/), "98765 43210");
    await user.selectOptions(screen.getByLabelText(/Blood group/), "O_NEG");
    await user.type(screen.getByLabelText(/Date of birth/), "1990-01-01");
    await user.click(screen.getByRole("button", { name: "Register donor" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registerDonor).toHaveBeenCalledWith(
      { fullName: "Ravi Kumar", phone: "9876543210", gender: null, bloodGroup: "O_NEG", dateOfBirth: "1990-01-01", lastDonationAt: null },
      expect.any(String),
    );
  });

  it("explains what is missing before sending anything", async () => {
    const registerDonor = vi.spyOn(bloodbankApi, "registerDonor");
    renderWithApp(<RegisterDonorDialog onClose={vi.fn()} />, { permissions: ["bloodbank.donors.manage"] });
    await userEvent.setup().click(screen.getByRole("button", { name: "Register donor" }));
    expect(await screen.findByText("Enter the donor's name")).toBeInTheDocument();
    expect(screen.getByText("Choose the blood group")).toBeInTheDocument();
    expect(registerDonor).not.toHaveBeenCalled();
  });
});

describe("RecordDonationDialog", () => {
  it("records a donation split into the chosen bags", async () => {
    const record = vi.spyOn(bloodbankApi, "recordDonation").mockResolvedValue({
      id: "don-1",
      donor: { id: "donor-1", donorNumber: "BD-000001", fullName: "Ravi Kumar", bloodGroup: "O_NEG" },
      kind: "WHOLE_BLOOD",
      donatedAt: "2026-12-06T04:30:00Z",
      volumeMl: 450,
      hemoglobinGdl: 14,
      weightKg: 70,
      screeningStatus: "PENDING",
      screenedAt: null,
      screeningNote: null,
      note: null,
      units: [unit({ status: "QUARANTINE" })],
      version: 1,
    });
    const onClose = vi.fn();
    renderWithApp(<RecordDonationDialog donor={donor()} onClose={onClose} />, { permissions: ["bloodbank.donors.manage"] });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Haemoglobin/), "14");
    await user.type(screen.getByLabelText(/Weight/), "70");
    await user.click(screen.getByLabelText("Platelets"));
    await user.click(screen.getByRole("button", { name: "Record donation" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(record).toHaveBeenCalledWith(
      {
        donorId: "donor-1",
        kind: "WHOLE_BLOOD",
        volumeMl: 450,
        hemoglobinGdl: 14,
        weightKg: 70,
        components: [
          { component: "PRBC", volumeMl: 280 },
          { component: "FFP", volumeMl: 200 },
          { component: "PLATELETS", volumeMl: 50 },
        ],
        note: null,
      },
      expect.any(String),
    );
  });

  it("refuses a donation with no bag chosen", async () => {
    const record = vi.spyOn(bloodbankApi, "recordDonation");
    renderWithApp(<RecordDonationDialog donor={donor()} onClose={vi.fn()} />, { permissions: ["bloodbank.donors.manage"] });
    const user = userEvent.setup();
    await user.click(screen.getByLabelText("Packed red cells"));
    await user.click(screen.getByLabelText("Fresh frozen plasma"));
    await user.click(screen.getByRole("button", { name: "Record donation" }));
    expect(await screen.findByText("Choose at least one bag")).toBeInTheDocument();
    expect(record).not.toHaveBeenCalled();
  });
});
