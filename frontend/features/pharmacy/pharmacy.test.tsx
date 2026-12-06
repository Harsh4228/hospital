import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { pharmacyApi } from "./api/pharmacy-api";
import { DispenseFormDialog } from "./components/dispense-form-dialog";
import { MedicinesPage } from "./components/medicines-page";
import { NewSalePage } from "./components/new-sale-page";
import { PharmacyOverviewPage } from "./components/pharmacy-overview-page";
import { SaleDetailPage } from "./components/sale-detail-page";
import { SaleReturnPage } from "./components/sale-return-page";
import {
  mockAllergyMedicine,
  mockBatchSummary,
  mockCetirizine,
  mockMedicineDetail,
  mockMedicineSummary,
  mockPharmacyOverview,
  mockPrescriptionDetail,
  mockSaleDetail,
} from "./test-fixtures";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/settings", () => ({
  useHospital: () => ({ isPending: false, isError: false, data: { name: "Test Hospital", state: "Karnataka" } }),
}));

const pharmacist = ["pharmacy.read", "pharmacy.medicines.manage", "pharmacy.purchases.create", "pharmacy.dispense", "pharmacy.returns.create"];
const page = <T,>(data: T[]) => ({ data, meta: { page: 1, pageSize: 25, total: data.length } });
const details = { "med-1": mockMedicineDetail, "med-2": mockCetirizine, "med-3": mockAllergyMedicine } as const;

function stubMedicines() {
  vi.spyOn(pharmacyApi, "listMedicines").mockResolvedValue(page([mockMedicineSummary, { ...mockAllergyMedicine, batchesCount: 1 }]));
  vi.spyOn(pharmacyApi, "getMedicine").mockImplementation(async (id) => details[id as keyof typeof details]);
}

describe("PharmacyOverviewPage", () => {
  it("shows today's sales and warns about expired stock in words", async () => {
    vi.spyOn(pharmacyApi, "getOverview").mockResolvedValue(mockPharmacyOverview);
    vi.spyOn(pharmacyApi, "listMedicines").mockResolvedValue(page([mockMedicineSummary]));
    vi.spyOn(pharmacyApi, "listBatches").mockResolvedValue(page([mockBatchSummary]));
    renderWithApp(<PharmacyOverviewPage />, { permissions: pharmacist });
    expect(await screen.findByText("1 expired batch still in stock")).toBeInTheDocument();
    expect(await screen.findByText("₹8,500.00")).toBeInTheDocument();
    expect(await screen.findByText("B-2026-01")).toBeInTheDocument();
  });
});

describe("MedicinesPage", () => {
  it("adds a medicine with its price in paise", async () => {
    vi.spyOn(pharmacyApi, "listMedicines").mockResolvedValue(page([mockMedicineSummary]));
    const create = vi.spyOn(pharmacyApi, "createMedicine").mockResolvedValue(mockMedicineDetail);
    renderWithApp(<MedicinesPage />, { permissions: pharmacist });
    const user = userEvent.setup();
    expect(await screen.findByText("Paracetamol 500mg")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add medicine" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^Name/), "Cetirizine 10mg");
    await user.type(within(dialog).getByLabelText(/^Code/), "cet10");
    await user.type(within(dialog).getByLabelText(/^Form/), "Tablet");
    await user.type(within(dialog).getByLabelText(/^Price/), "10.50");
    await user.click(within(dialog).getByRole("button", { name: "Add medicine" }));

    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ code: "CET10", name: "Cetirizine 10mg", priceMinor: 1050, taxPercent: 5, genericName: null }),
        expect.any(String),
      ),
    );
  });
});

describe("DispenseFormDialog", () => {
  function setup() {
    stubMedicines();
    vi.spyOn(pharmacyApi, "getPrescription").mockResolvedValue(mockPrescriptionDetail);
    renderWithApp(<DispenseFormDialog visitId="visit-1" onClose={vi.fn()} />, { permissions: pharmacist });
    return userEvent.setup();
  }

  it("shows the patient's allergies and the price from the medicine list, with no price input", async () => {
    setup();
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Allergy: Penicillin")).toBeInTheDocument();
    expect(await within(dialog).findByText("₹25.00 + 5% GST")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Price/)).not.toBeInTheDocument();
  });

  it("needs a reason for a different medicine and for an allergy, then sends both", async () => {
    const user = setup();
    const dispense = vi.spyOn(pharmacyApi, "dispense").mockResolvedValue(mockSaleDetail);
    const dialog = await screen.findByRole("dialog");
    await user.click(await within(dialog).findByLabelText("Dispense Cetirizine 10mg"));
    await user.click(within(dialog).getAllByRole("combobox", { name: /Medicine given/ })[0]!);
    await user.click(await within(dialog).findByRole("option", { name: /Amoxicillin 250mg/ }));

    expect(await within(dialog).findByText("Allergy warning")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Dispense medicines" }));
    expect(await within(dialog).findByText("Give the reason for giving a different medicine")).toBeInTheDocument();
    expect(dispense).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText(/Reason for a different medicine/), "Paracetamol out of stock");
    await user.click(within(dialog).getByRole("button", { name: "Dispense medicines" }));
    expect(await within(dialog).findByText("Give the reason to dispense anyway")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Reason to dispense anyway/), "Doctor confirmed");
    await user.click(within(dialog).getByRole("button", { name: "Dispense medicines" }));
    await vi.waitFor(() =>
      expect(dispense).toHaveBeenCalledWith(
        {
          visitId: "visit-1",
          patientId: "patient-1",
          note: null,
          allergyOverrideReason: "Doctor confirmed",
          prescriberName: null,
          prescriberRegistrationNumber: null,
          items: [{ prescriptionItemId: "item-1", medicineId: "med-3", batchId: "batch-3", quantity: 1, substitutionReason: "Paracetamol out of stock" }],
        },
        expect.any(String),
      ),
    );
  });

  it("stops on the API's allergy warning and resends with the reason", async () => {
    const user = setup();
    const dispense = vi
      .spyOn(pharmacyApi, "dispense")
      .mockRejectedValueOnce(
        new ApiError(422, {
          code: "ALLERGY_WARNING",
          message: "The patient has a recorded allergy",
          details: { allergyWarnings: [{ medicineId: "med-1", medicine: "Paracetamol 500mg", allergens: ["Paracetamol"] }] },
        }),
      )
      .mockResolvedValueOnce(mockSaleDetail);
    const dialog = await screen.findByRole("dialog");
    await user.click(await within(dialog).findByLabelText("Dispense Cetirizine 10mg"));
    await user.click(within(dialog).getByRole("button", { name: "Dispense medicines" }));

    expect(await within(dialog).findByText("Not given: the patient is allergic")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Reason to dispense anyway/), "Tolerated before");
    await user.click(within(dialog).getByRole("button", { name: "Dispense medicines" }));
    await vi.waitFor(() => expect(dispense).toHaveBeenLastCalledWith(expect.objectContaining({ allergyOverrideReason: "Tolerated before" }), expect.any(String)));
  });
});

describe("NewSalePage", () => {
  it("records a walk-in sale priced by the API, without price inputs", async () => {
    stubMedicines();
    const create = vi.spyOn(pharmacyApi, "createSale").mockResolvedValue(mockSaleDetail);
    renderWithApp(<NewSalePage />, { permissions: ["pharmacy.read", "pharmacy.dispense"] });
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: /^Medicine/ }));
    await user.click(await screen.findByRole("option", { name: /Paracetamol 500mg/ }));
    await screen.findByRole("option", { name: /B-2026-02/ });
    await user.selectOptions(screen.getByLabelText(/^Batch/), "batch-2");
    await user.clear(screen.getByLabelText(/^Quantity/));
    await user.type(screen.getByLabelText(/^Quantity/), "2");
    expect(screen.getByText(/Line total ₹52.50/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Record sale" }));
    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        { patientId: null, note: null, allergyOverrideReason: null, items: [{ medicineId: "med-1", batchId: "batch-2", quantity: 2 }] },
        expect.any(String),
      ),
    );
  });
});

describe("SaleReturnPage", () => {
  it("previews the refund and refuses more than was sold", async () => {
    vi.spyOn(pharmacyApi, "getSale").mockResolvedValue(mockSaleDetail);
    const create = vi.spyOn(pharmacyApi, "createReturn").mockResolvedValue({
      id: "ret-1",
      returnNumber: "PHR-0001",
      saleId: "sale-1",
      patientId: "patient-1",
      totalMinor: 5250,
      reason: "Not needed",
      refundTo: "CASHIER",
      createdAt: "2026-10-22T10:00:00.000Z",
      lines: [],
    });
    renderWithApp(<SaleReturnPage saleId="sale-1" />, { permissions: ["pharmacy.read", "pharmacy.returns.create"] });
    const user = userEvent.setup();
    const qty = await screen.findByLabelText("Paracetamol 500mg");

    await user.type(qty, "6");
    await user.type(screen.getByLabelText(/Reason for the return/), "Not needed");
    await user.click(screen.getByRole("button", { name: "Record return" }));
    expect(await screen.findByText("At most 5 can be returned")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await user.clear(qty);
    await user.type(qty, "2");
    expect(screen.getByLabelText("Refund for Paracetamol 500mg")).toHaveTextContent("₹52.50");
    await user.click(screen.getByRole("button", { name: "Record return" }));
    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith({ saleId: "sale-1", reason: "Not needed", items: [{ saleLineId: "sl-1", medicineId: "med-1", batchId: "batch-1", quantity: 2 }] }, expect.any(String)),
    );
  });
});

describe("SaleReturnPage after an earlier return", () => {
  it("caps each line at what was sold less what came back already", async () => {
    vi.spyOn(pharmacyApi, "getSale").mockResolvedValue({
      ...mockSaleDetail,
      lines: [
        { ...mockSaleDetail.lines[0], returnedQuantity: 3 },
        { ...mockSaleDetail.lines[0], id: "sl-2", medicineName: "Cetirizine 10mg", medicineId: "med-2", returnedQuantity: 5 },
      ],
    });
    const create = vi.spyOn(pharmacyApi, "createReturn");
    renderWithApp(<SaleReturnPage saleId="sale-1" />, { permissions: ["pharmacy.read", "pharmacy.returns.create"] });
    const user = userEvent.setup();
    const qty = await screen.findByLabelText("Paracetamol 500mg");
    expect(screen.getByText("Up to 2")).toBeInTheDocument();
    expect(screen.getByText("All returned")).toBeInTheDocument();
    expect(screen.queryByLabelText("Cetirizine 10mg")).not.toBeInTheDocument();

    await user.type(qty, "3");
    await user.type(screen.getByLabelText(/Reason for the return/), "Not needed");
    await user.click(screen.getByRole("button", { name: "Record return" }));
    expect(await screen.findByText("At most 2 can be returned")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });
});

describe("SaleDetailPage", () => {
  it("prints the invoice with each line's batch, rate and GST, and the bill it is on", async () => {
    vi.spyOn(pharmacyApi, "getSale").mockResolvedValue(mockSaleDetail);
    renderWithApp(<SaleDetailPage saleId="sale-1" />, { permissions: ["pharmacy.read"] });
    const lines = await screen.findByRole("table", { name: "Medicines sold" });
    expect(within(lines).getByText("B-2026-01")).toBeInTheDocument();
    expect(within(lines).getByText("₹25.00")).toBeInTheDocument();
    expect(screen.getByText("BILL-26-27-00042")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Return medicines" })).not.toBeInTheDocument();
  });
});
