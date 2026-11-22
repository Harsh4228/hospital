import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "./dialog";

describe("Dialog", () => {
  it("stays open when it mounts open (React runs effects twice in development)", () => {
    const onClose = vi.fn();
    render(
      <StrictMode>
        <Dialog open onClose={onClose} title="Admit patient">
          Form
        </Dialog>
      </StrictMode>,
    );
    expect(screen.getByRole("dialog", { hidden: true })).toHaveAttribute("open");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("tells the page when the user closes it", async () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Admit patient">
        Form
      </Dialog>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
