import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { assetsApi } from "../api/assets-api";
import { breakdown, schedule } from "../test-fixtures";
import { RecordVisitDialog, ResolveBreakdownDialog } from "./dialogs";

vi.mock("@/features/settings", () => ({ useActiveDepartments: () => ({ data: { data: [] } }) }));

describe("ResolveBreakdownDialog", () => {
  it("resolves with the repair cost in paise and the version it loaded", async () => {
    const resolve = vi.spyOn(assetsApi, "resolveBreakdown").mockResolvedValue(breakdown({ status: "RESOLVED", downtimeMinutes: 90 }));
    const onClose = vi.fn();
    renderWithApp(<ResolveBreakdownDialog breakdown={breakdown()} onClose={onClose} />, { permissions: ["assets.manage"] });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/What was done/), "Replaced sensor");
    await user.type(screen.getByLabelText(/Repair cost/), "2500.50");
    await user.click(screen.getByRole("button", { name: "Resolve breakdown" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(resolve).toHaveBeenCalledWith("bd-1", { version: 2, resolution: "Replaced sensor", vendor: "MedServe", costPaise: 250_050 });
  });

  it("asks what was done before sending", async () => {
    const resolve = vi.spyOn(assetsApi, "resolveBreakdown");
    renderWithApp(<ResolveBreakdownDialog breakdown={breakdown()} onClose={vi.fn()} />, { permissions: ["assets.manage"] });
    await userEvent.setup().click(screen.getByRole("button", { name: "Resolve breakdown" }));
    expect(await screen.findByText("Say what was done")).toBeInTheDocument();
    expect(resolve).not.toHaveBeenCalled();
  });
});

describe("RecordVisitDialog", () => {
  it("records a visit with each check and its cost", async () => {
    const record = vi.spyOn(assetsApi, "recordVisit").mockResolvedValue(schedule({ nextDueOn: "2027-03-06" }));
    const onClose = vi.fn();
    renderWithApp(<RecordVisitDialog schedule={schedule()} today="2026-12-06" onClose={onClose} />, { permissions: ["assets.manage"] });
    const user = userEvent.setup();
    await user.click(screen.getByLabelText("Alarms"));
    await user.type(screen.getByLabelText(/Cost/), "500");
    await user.click(screen.getByRole("button", { name: "Record visit" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(record).toHaveBeenCalledWith(
      "pm-1",
      { version: 3, doneOn: "2026-12-06", results: [{ item: "Filters", ok: true }, { item: "Alarms", ok: false }], vendor: null, costPaise: 50_000, notes: null },
      expect.any(String),
    );
  });
});
