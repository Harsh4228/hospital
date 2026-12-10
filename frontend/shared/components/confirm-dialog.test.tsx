import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { ConfirmDialog } from "./confirm-dialog";

function setup(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  renderWithApp(
    <ConfirmDialog open onClose={onClose} onConfirm={onConfirm} title="Remove document?" confirmLabel="Remove document" {...props}>
      It is kept for the record.
    </ConfirmDialog>,
  );
  return { onConfirm, onClose };
}

describe("ConfirmDialog", () => {
  it("shows the title and explanation", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Remove document?", hidden: true })).toBeInTheDocument();
    expect(screen.getByText("It is kept for the record.")).toBeInTheDocument();
  });

  it("calls onConfirm from the confirm button", async () => {
    const { onConfirm } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Remove document", hidden: true }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("calls onClose from Cancel", async () => {
    const { onClose, onConfirm } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Cancel", hidden: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("disables the confirm button while pending", () => {
    setup({ pending: true });
    expect(screen.getByRole("button", { name: "Remove document", hidden: true })).toBeDisabled();
  });

  it("shows the error text", () => {
    setup({ error: "The server is down." });
    expect(screen.getByText("The server is down.")).toBeInTheDocument();
  });
});
