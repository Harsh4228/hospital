import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { inventoryApi } from "../api/inventory-api";
import { poApi } from "../api/po-api";
import { purchaseOrder } from "../test-fixtures";
import { PurchaseOrderDetailPage } from "./purchase-order-detail-page";
import { ReceiveGoodsPage } from "./receive-goods-page";

const empty = { data: [], meta: { page: 1, pageSize: 100, total: 0 } };

describe("ReceiveGoodsPage against a purchase order", () => {
  it("fills in the open lines and sends the order and line ids with the receipt", async () => {
    const order = purchaseOrder();
    vi.spyOn(poApi, "getOrder").mockResolvedValue(order);
    vi.spyOn(inventoryApi, "listSuppliers").mockResolvedValue({ ...empty, data: [{ id: "sup-1", name: "MedSupply Traders" }] } as never);
    vi.spyOn(inventoryApi, "listItems").mockResolvedValue({ ...empty, data: [{ id: "item-1", name: "Gauze swab 10 cm", unit: "pack" }] } as never);
    vi.spyOn(inventoryApi, "listLocations").mockResolvedValue(empty as never);
    const create = vi.spyOn(inventoryApi, "createPurchase").mockResolvedValue({ id: "grn-1", purchaseNumber: "GRN-26-27-00001" } as never);
    renderWithApp(<ReceiveGoodsPage purchaseOrderId="po-1" />, { permissions: ["inventory.purchases.create"] });
    const user = userEvent.setup();

    expect(await screen.findByRole("heading", { name: "Receive goods against PO-26-27-00001" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Quantity/)).toHaveValue("12");
    await screen.findByRole("option", { name: "Gauze swab 10 cm (pack)" });
    await user.click(screen.getByRole("button", { name: "Receive into stock" }));

    await vi.waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0]).toMatchObject({
      supplierId: "sup-1",
      purchaseOrderId: "po-1",
      lines: [{ itemId: "item-1", purchaseOrderLineId: "pol-1", quantity: 12, unitCostMinor: 1250 }],
    });
  });
});

describe("PurchaseOrderDetailPage", () => {
  it("lets another user approve a submitted order", async () => {
    const order = purchaseOrder({ status: "SUBMITTED" });
    vi.spyOn(poApi, "getOrder").mockResolvedValue(order);
    const act = vi.spyOn(poApi, "act").mockResolvedValue({ ...order, status: "APPROVED", version: 4 });
    renderWithApp(<PurchaseOrderDetailPage orderId="po-1" />, { permissions: ["inventory.read", "inventory.po.approve"] });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Approve order" }));
    await vi.waitFor(() => expect(act).toHaveBeenCalledWith("po-1", "approve", { version: 3 }, expect.any(String)));
  });

  it("asks for a reason before rejecting", async () => {
    const order = purchaseOrder({ status: "SUBMITTED" });
    vi.spyOn(poApi, "getOrder").mockResolvedValue(order);
    const act = vi.spyOn(poApi, "act").mockResolvedValue({ ...order, status: "REJECTED" });
    renderWithApp(<PurchaseOrderDetailPage orderId="po-1" />, { permissions: ["inventory.read", "inventory.po.approve"] });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Reject order" }));
    const dialogButtons = screen.getAllByRole("button", { name: "Reject order" });
    await user.click(dialogButtons[dialogButtons.length - 1]!);
    expect(await screen.findByText("Say why the order is rejected")).toBeInTheDocument();
    expect(act).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Reason/), "Rates too high");
    await user.click(dialogButtons[dialogButtons.length - 1]!);
    await vi.waitFor(() => expect(act).toHaveBeenCalledWith("po-1", "reject", { version: 3, reason: "Rates too high" }, expect.any(String)));
  });

  it("offers Receive goods on an approved order", async () => {
    vi.spyOn(poApi, "getOrder").mockResolvedValue(purchaseOrder());
    renderWithApp(<PurchaseOrderDetailPage orderId="po-1" />, { permissions: ["inventory.read", "inventory.purchases.create"] });
    expect(await screen.findByRole("link", { name: "Receive goods" })).toHaveAttribute("href", "/inventory/purchases/new?po=po-1");
  });
});
