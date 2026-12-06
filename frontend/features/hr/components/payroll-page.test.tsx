import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { hrApi } from "../api/hr-api";
import { structure } from "../test-fixtures";
import { SalaryStructureDialog } from "./payroll-page";

describe("SalaryStructureDialog", () => {
  it("saves the edited structure in paise with the loaded version", async () => {
    const save = vi.spyOn(hrApi, "saveStructure").mockResolvedValue(structure());
    const onClose = vi.fn();
    renderWithApp(<SalaryStructureDialog structure={structure()} onClose={onClose} />, { permissions: ["hr.payroll.manage"] });
    const user = userEvent.setup();
    const basic = screen.getByLabelText(/Basic/);
    await user.clear(basic);
    await user.type(basic, "32000");
    await user.click(screen.getByRole("button", { name: "Save salary structure" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith("staff-1", { version: 3, basicMinor: 3_200_000, allowances: [{ name: "HRA", amountMinor: 1_200_000 }], deductions: [], pfRateBp: 1200, esiRateBp: 75 });
  });

  it("refuses an amount that is not money", async () => {
    const save = vi.spyOn(hrApi, "saveStructure");
    renderWithApp(<SalaryStructureDialog structure={structure()} onClose={vi.fn()} />, { permissions: ["hr.payroll.manage"] });
    const user = userEvent.setup();
    const basic = screen.getByLabelText(/Basic/);
    await user.clear(basic);
    await user.type(basic, "lots");
    await user.click(screen.getByRole("button", { name: "Save salary structure" }));
    expect(await screen.findByText("Enter an amount, e.g. 25000 or 25000.50")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });
});
