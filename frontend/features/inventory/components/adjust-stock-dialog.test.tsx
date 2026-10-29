import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api-client";
import { renderWithApp } from "@/shared/test/render";
import { inventoryApi } from "../api/inventory-api";
import { batch, itemDetail } from "../test-fixtures";
import { AdjustStockDialog } from "./adjust-stock-dialog";

const item = itemDetail({ batches: [batch(), batch({ id: "batch-2", batchNumber: "GZ-002", quantity: 10 })], quantityOnHand: 50 });

function setup(mode: "ADD" | "REMOVE" | "COUNT") {
  vi.spyOn(inventoryApi, "listLocations").mockResolvedValue({
    data: [{ id: "loc-2", code: "OT-1", name: "OT store", description: null, isActive: true, version: 1, batches: 0, units: 0, valueMinor: 0, createdAt: "", updatedAt: "" }],
    meta: { page: 1, pageSize: 100, total: 1 },
  });
  const adjust = vi.spyOn(inventoryApi, "adjustStock").mockResolvedValue(item);
  const onClose = vi.fn();
  renderWithApp(<AdjustStockDialog item={item} mode={mode} onClose={onClose} />, { permissions: ["inventory.stock.adjust"] });
  return { user: userEvent.setup(), adjust, onClose };
}

describe("AdjustStockDialog", () => {
  it("removes stock from a chosen batch", async () => {
    const { user, adjust, onClose } = setup("REMOVE");
    expect(screen.getByRole("heading", { name: "Remove stock: Gauze swab 10 cm" })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Reason/), "Damaged");
    await user.type(screen.getByLabelText(/Quantity/), "3");
    await user.selectOptions(screen.getByLabelText("From batch"), "batch-2");
    await user.type(screen.getByLabelText("Note (optional)"), "Dropped in the ward");
    await user.click(screen.getByRole("button", { name: "Remove stock" }));

    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(adjust).toHaveBeenCalledWith("item-1", { kind: "REMOVE", reason: "DAMAGED", quantity: 3, batchId: "batch-2", note: "Dropped in the ward" }, expect.any(String));
  });

  it("explains what is missing before sending anything", async () => {
    const { user, adjust } = setup("REMOVE");
    await user.click(screen.getByRole("button", { name: "Remove stock" }));
    expect(await screen.findByText("Choose a reason", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Enter a whole number")).toBeInTheDocument();
    expect(adjust).not.toHaveBeenCalled();
  });

  it("adds stock with its cost in paise and the place it is put", async () => {
    const { user, adjust, onClose } = setup("ADD");
    await user.selectOptions(screen.getByLabelText(/Reason/), "Opening stock");
    await user.type(screen.getByLabelText(/Quantity/), "25");
    await user.type(screen.getByLabelText("Batch number"), "GZ-777");
    await user.type(screen.getByLabelText(/Unit cost/), "12.5");
    await user.selectOptions(screen.getByLabelText("Put in"), await screen.findByRole("option", { name: "OT store" }));
    await user.click(screen.getByRole("button", { name: "Add stock" }));

    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(adjust).toHaveBeenCalledWith(
      "item-1",
      { kind: "ADD", reason: "OPENING_STOCK", quantity: 25, batchNumber: "GZ-777", expiryDate: null, unitCostMinor: 1250, locationId: "loc-2", note: null },
      expect.any(String),
    );
  });

  it("books a count of the whole item", async () => {
    const { user, adjust } = setup("COUNT");
    await user.type(screen.getByLabelText(/On the shelf/), "46");
    await user.click(screen.getByRole("button", { name: "Correct a count" }));
    await vi.waitFor(() => expect(adjust).toHaveBeenCalledWith("item-1", { kind: "COUNT", countedQuantity: 46, batchId: null, note: null }, expect.any(String)));
  });

  it("shows the API's reason when the change is refused", async () => {
    const { user, adjust, onClose } = setup("REMOVE");
    adjust.mockRejectedValue(new ApiError(422, { code: "INSUFFICIENT_STOCK", message: "Only 10 pack left in batch GZ-002.", details: null }));
    await user.selectOptions(screen.getByLabelText(/Reason/), "Lost");
    await user.type(screen.getByLabelText(/Quantity/), "11");
    await user.click(screen.getByRole("button", { name: "Remove stock" }));

    expect(await screen.findByText("Only 10 pack left in batch GZ-002.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
