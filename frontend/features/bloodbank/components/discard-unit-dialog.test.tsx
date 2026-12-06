import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { bloodbankApi } from "../api/bloodbank-api";
import { unit } from "../test-fixtures";
import { DiscardUnitDialog } from "./discard-unit-dialog";

describe("DiscardUnitDialog", () => {
  it("discards a bag with its reason and the version it loaded", async () => {
    const discard = vi.spyOn(bloodbankApi, "discardUnit").mockResolvedValue(unit({ status: "DISCARDED" }));
    const onClose = vi.fn();
    renderWithApp(<DiscardUnitDialog unit={unit()} onClose={onClose} />, { permissions: ["bloodbank.stock.manage"] });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Reason/), "Bag leaking");
    await user.click(screen.getByRole("button", { name: "Discard bag" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(discard).toHaveBeenCalledWith("unit-1", 2, "Bag leaking");
  });

  it("suggests the reason for an expired bag", () => {
    renderWithApp(<DiscardUnitDialog unit={unit({ expired: true })} onClose={vi.fn()} />, { permissions: ["bloodbank.stock.manage"] });
    expect(screen.getByLabelText(/Reason/)).toHaveValue("Expired");
  });
});
