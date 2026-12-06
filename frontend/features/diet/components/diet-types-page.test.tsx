import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { dietApi } from "../api/diet-api";
import { dietType } from "../test-fixtures";
import { DietTypeDialog } from "./diet-types-page";

describe("DietTypeDialog", () => {
  it("adds a diet type with its daily charge in paise", async () => {
    const create = vi.spyOn(dietApi, "createType").mockResolvedValue(dietType());
    const onClose = vi.fn();
    renderWithApp(<DietTypeDialog existing={null} onClose={onClose} />, { permissions: ["diet.masters.manage"] });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Name/), "Renal");
    await user.type(screen.getByLabelText(/Daily charge/), "120.50");
    await user.click(screen.getByRole("button", { name: "Save diet type" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith({ name: "Renal", description: null, dailyChargeMinor: 12050, serviceId: null }, expect.any(String));
  });

  it("edits with the version it loaded and keeps the linked service", async () => {
    const update = vi.spyOn(dietApi, "updateType").mockResolvedValue(dietType());
    renderWithApp(<DietTypeDialog existing={dietType({ serviceId: "svc-1" })} onClose={vi.fn()} />, { permissions: ["diet.masters.manage"] });
    const user = userEvent.setup();
    expect(screen.getByLabelText(/Daily charge/)).toHaveValue("150.00");
    await user.clear(screen.getByLabelText(/Daily charge/));
    await user.click(screen.getByRole("button", { name: "Save diet type" }));
    await vi.waitFor(() => expect(update).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith("type-1", { name: "Diabetic", description: "No added sugar", dailyChargeMinor: null, serviceId: "svc-1", isActive: true, version: 3 });
  });
});
