import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { pharmacyApi } from "./api/pharmacy-api";
import { MedicinesPage } from "./components/medicines-page";
import { NewSalePage } from "./components/new-sale-page";
import { NewSupplierReturnPage, SupplierReturnDetailPage } from "./components/supplier-returns-page";
import { mockMedicineDetail, mockMedicineSummary } from "./test-fixtures";
import type { PharmacyExpiryReport, PharmacySupplierReturnDetail } from "./types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const page = <T,>(data: T[], total = data.length) => ({ data, meta: { page: 1, pageSize: 20, total } });

const sentReturn: PharmacySupplierReturnDetail = {
  id: "sr-1",
  returnNumber: "PH-SR-1",
  supplierId: "sup-1",
  supplierName: "MedSupply Traders",
  status: "SENT",
  reason: "Expired",
  totalMinor: 5000,
  creditAmountMinor: null,
  lineCount: 1,
  createdAt: "2026-11-01T10:00:00.000Z",
  version: 2,
  lines: [],
};

const expiry: PharmacyExpiryReport = {
  data: [
    {
      id: "batch-1",
      medicineId: "med-1",
      medicineCode: "PCM500",
      medicineName: "Paracetamol 500mg",
      batchNumber: "B-1",
      expiryDate: "2026-12-20",
      daysToExpiry: 14,
      quantity: 8,
      unitCostMinor: 200,
      costValueMinor: 1600,
      isExpired: false,
    },
  ],
  meta: { page: 1, pageSize: 100, total: 130 },
  summary: { days: 90, until: "2027-03-06", costValueMinor: 1600, expiredCostValueMinor: 0 },
};

describe("Supplier credit", () => {
  it("refuses a credit over the return's value before calling the API, and sends the version", async () => {
    vi.spyOn(pharmacyApi, "getSupplierReturn").mockResolvedValue(sentReturn);
    const credit = vi.spyOn(pharmacyApi, "creditSupplierReturn").mockResolvedValue({ ...sentReturn, status: "CREDITED" });
    renderWithApp(<SupplierReturnDetailPage returnId="sr-1" />, { permissions: ["pharmacy.read", "pharmacy.supplier_returns.manage"] });
    const user = userEvent.setup();
    const amount = await screen.findByLabelText(/Credit amount/);
    await user.clear(amount);
    await user.type(amount, "60");
    await user.click(screen.getByRole("button", { name: "Record credit" }));
    expect(await screen.findByText("Enter at most ₹50.00")).toBeInTheDocument();
    expect(credit).not.toHaveBeenCalled();

    await user.clear(amount);
    await user.type(amount, "45.50");
    await user.click(screen.getByRole("button", { name: "Record credit" }));
    await vi.waitFor(() => expect(credit).toHaveBeenCalledWith("sr-1", { version: 2, creditAmountMinor: 4550, creditNoteNumber: null }));
  });
});

describe("NewSupplierReturnPage", () => {
  it("searches suppliers on the server, says when more batches than shown are near expiry, and needs a supplier", async () => {
    const report = vi.spyOn(pharmacyApi, "expiryReport").mockResolvedValue(expiry);
    const suppliers = vi.spyOn(pharmacyApi, "listSuppliers").mockResolvedValue(page([{ id: "sup-1", name: "MedSupply Traders" }]));
    const create = vi.spyOn(pharmacyApi, "createSupplierReturn");
    renderWithApp(<NewSupplierReturnPage />, { permissions: ["pharmacy.read", "pharmacy.supplier_returns.manage"] });
    const user = userEvent.setup();

    expect(await screen.findByText(/Showing the first 1 of 130 batches/)).toBeInTheDocument();
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ days: 90, pageSize: 100 }));

    await user.type(screen.getByLabelText("Quantity to return"), "2");
    await user.click(screen.getByRole("button", { name: "Save draft return" }));
    expect(await screen.findByText("Choose the supplier")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await user.type(screen.getByRole("combobox", { name: /Supplier/ }), "Med");
    await vi.waitFor(() => expect(suppliers).toHaveBeenCalledWith("Med"));
    await user.click(await screen.findByRole("option", { name: /MedSupply Traders/ }));
    expect(screen.getByRole("combobox", { name: /Supplier/ })).toHaveValue("MedSupply Traders");
  });
});

describe("NewSalePage", () => {
  it("searches medicines on the server rather than a capped list, and shows a list error in the picker", async () => {
    const list = vi.spyOn(pharmacyApi, "listMedicines").mockRejectedValue(new ApiError(500, { code: "INTERNAL", message: "Server down", details: null }));
    renderWithApp(<NewSalePage />, { permissions: ["pharmacy.read", "pharmacy.dispense"] });
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: /^Medicine/ }));
    expect(await screen.findByText(/Could not load the list: Server down/)).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ pageSize: 20, isActive: true }));

    list.mockResolvedValue(page([mockMedicineSummary]));
    await user.type(screen.getByRole("combobox", { name: /^Medicine/ }), "para");
    await vi.waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ search: "para" })));
  });

  it("puts the API's line errors next to the line", async () => {
    vi.spyOn(pharmacyApi, "listMedicines").mockResolvedValue(page([mockMedicineSummary]));
    vi.spyOn(pharmacyApi, "getMedicine").mockResolvedValue(mockMedicineDetail);
    vi.spyOn(pharmacyApi, "createSale").mockRejectedValue(
      new ApiError(400, { code: "VALIDATION_ERROR", message: "Check the form", details: [{ path: "items.0.quantity", message: "Too many for one sale" }] }),
    );
    renderWithApp(<NewSalePage />, { permissions: ["pharmacy.read", "pharmacy.dispense"] });
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: /^Medicine/ }));
    await user.click(await screen.findByRole("option", { name: /Paracetamol 500mg/ }));
    await screen.findByRole("option", { name: /B-2026-02/ });
    await user.selectOptions(screen.getByLabelText(/^Batch/), "batch-2");
    await user.click(screen.getByRole("button", { name: "Record sale" }));
    expect(await screen.findByText("Too many for one sale")).toBeInTheDocument();
    expect(screen.queryByText("Check the form")).not.toBeInTheDocument();
  });
});

describe("MedicinesPage editing", () => {
  it("sends the version it loaded and shows the API's price error on the price field", async () => {
    vi.spyOn(pharmacyApi, "listMedicines").mockResolvedValue(page([mockMedicineSummary]));
    vi.spyOn(pharmacyApi, "getMedicine").mockResolvedValue({ ...mockMedicineDetail, version: 7 });
    const update = vi
      .spyOn(pharmacyApi, "updateMedicine")
      .mockRejectedValue(new ApiError(400, { code: "VALIDATION_ERROR", message: "Check the form", details: [{ path: "priceMinor", message: "Price is too high" }] }));
    renderWithApp(<MedicinesPage />, { permissions: ["pharmacy.read", "pharmacy.medicines.manage"] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const name = await screen.findByLabelText(/^Name/);
    expect(name).toHaveValue(mockMedicineDetail.name);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith(mockMedicineDetail.id, expect.objectContaining({ version: 7 })));
    expect(await screen.findByText("Price is too high")).toBeInTheDocument();
  });
});
