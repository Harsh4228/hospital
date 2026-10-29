import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { inventoryApi } from "../api/inventory-api";
import { batch, dayFromToday, itemDetail } from "../test-fixtures";
import { ItemDetailPage } from "./item-detail-page";

const expiredBatch = batch({ id: "batch-old", batchNumber: "GZ-OLD", expiryDate: dayFromToday(-3), quantity: 6 });

function setup(item = itemDetail(), permissions = ["inventory.read", "inventory.items.manage", "inventory.stock.adjust"]) {
  vi.spyOn(inventoryApi, "getItem").mockResolvedValue(item);
  vi.spyOn(inventoryApi, "listLocations").mockResolvedValue({ data: [], meta: { page: 1, pageSize: 100, total: 0 } });
  vi.spyOn(inventoryApi, "listSuppliers").mockResolvedValue({ data: [], meta: { page: 1, pageSize: 100, total: 0 } });
  renderWithApp(<ItemDetailPage itemId={item.id} />, { permissions });
  return userEvent.setup();
}

describe("ItemDetailPage", () => {
  it("shows the stock, its value and each batch with where it is kept", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "Gauze swab 10 cm" })).toBeInTheDocument();
    // 40 packs at ₹12.50
    expect(screen.getAllByText("₹500.00").length).toBeGreaterThan(0);
    const batches = screen.getByRole("table", { name: "Batches in stock" });
    expect(within(batches).getByText("GZ-001")).toBeInTheDocument();
    expect(within(batches).getByText("Main store, rack 1")).toBeInTheDocument();
    expect(screen.queryByText("Expired stock on the shelf")).not.toBeInTheDocument();
  });

  it("offers stock changes only to staff who may adjust stock", async () => {
    setup(itemDetail(), ["inventory.read"]);
    await screen.findByRole("heading", { name: "Gauze swab 10 cm" });
    expect(screen.queryByRole("button", { name: "Add stock" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit item" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove item" })).not.toBeInTheDocument();
  });

  it("warns about expired stock and writes it off after confirming", async () => {
    const item = itemDetail({ batches: [expiredBatch, batch()], quantityOnHand: 46 });
    const user = setup(item);
    const writeOff = vi.spyOn(inventoryApi, "writeOffExpired").mockResolvedValue(itemDetail());

    expect(await screen.findByText("Expired stock on the shelf")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Write off expired" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/1 expired batch \(6 pack\)/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Reason (optional)"), "Monthly check");
    await user.click(within(dialog).getByRole("button", { name: "Write off expired stock" }));

    await vi.waitFor(() => expect(writeOff).toHaveBeenCalledWith("item-1", "Monthly check", expect.any(String)));
  });

  it("removes the item with the version it loaded, then goes back to the list", async () => {
    const user = setup();
    const remove = vi.spyOn(inventoryApi, "removeItem").mockResolvedValue(undefined);

    await user.click(await screen.findByRole("button", { name: "Remove item" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/40 pack still in stock are written off/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Remove item" }));

    await vi.waitFor(() => expect(useRouter().push).toHaveBeenCalledWith("/inventory/items"));
    expect(remove).toHaveBeenCalledWith("item-1", { version: 3, note: null }, expect.any(String));
  });

  it("says so when the item no longer exists", async () => {
    vi.spyOn(inventoryApi, "getItem").mockRejectedValue(new (await import("@/shared/lib/api-client")).ApiError(404, { code: "NOT_FOUND", message: "Not found", details: null }));
    renderWithApp(<ItemDetailPage itemId="gone" />, { permissions: ["inventory.read"] });
    expect(await screen.findByText("Item not found")).toBeInTheDocument();
  });
});
