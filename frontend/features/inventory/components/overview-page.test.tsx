import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { inventoryApi } from "../api/inventory-api";
import { overview } from "../test-fixtures";
import { OverviewPage } from "./overview-page";

describe("OverviewPage", () => {
  it("shows what to order, with the suggested quantity, supplier and cost", async () => {
    vi.spyOn(inventoryApi, "getOverview").mockResolvedValue(overview());
    renderWithApp(<OverviewPage />, { permissions: ["inventory.read", "inventory.purchases.create"] });

    await screen.findByRole("row", { name: /Gloves, medium/ });
    const toOrder = screen.getByRole("table", { name: "Items to order" });
    const row = within(toOrder).getByRole("row", { name: /Gloves, medium/ });
    expect(within(row).getByText("26")).toBeInTheDocument();
    expect(within(row).getByText("MedSupply Traders")).toBeInTheDocument();
    expect(within(row).getByText("₹6,500.00")).toBeInTheDocument();
    expect(screen.getByText("₹4,56,789.00")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Receive goods/ }).length).toBeGreaterThan(0);
  });

  it("lists batches about to expire, and stock value by category", async () => {
    vi.spyOn(inventoryApi, "getOverview").mockResolvedValue(overview());
    renderWithApp(<OverviewPage />, { permissions: ["inventory.read"] });

    await screen.findByText("GZ-009");
    const expiring = screen.getByRole("table", { name: "Expired and expiring batches" });
    expect(within(expiring).getByText("GZ-009")).toBeInTheDocument();
    expect(within(expiring).getByText("10 days left")).toBeInTheDocument();

    const categories = screen.getByRole("table", { name: "Stock value by category" });
    expect(within(categories).getByRole("rowheader", { name: "Consumable" })).toBeInTheDocument();
    expect(within(categories).getByText("₹3,00,000.00")).toBeInTheDocument();
    // No goods-received action without the permission.
    expect(screen.queryByRole("link", { name: /Receive goods/ })).not.toBeInTheDocument();
  });

  it("puts expired stock at the top, as critical", async () => {
    vi.spyOn(inventoryApi, "getOverview").mockResolvedValue(overview({ expired: 2 }));
    renderWithApp(<OverviewPage />, { permissions: ["inventory.read"] });
    expect(await screen.findByText("2 expired batches still in stock")).toBeInTheDocument();
  });

  it("says when there is nothing to order", async () => {
    vi.spyOn(inventoryApi, "getOverview").mockResolvedValue(overview({ needToOrder: 0, reorder: [] }));
    renderWithApp(<OverviewPage />, { permissions: ["inventory.read"] });
    expect(await screen.findByText("Nothing to order. Every item is above its reorder level.")).toBeInTheDocument();
  });
});
