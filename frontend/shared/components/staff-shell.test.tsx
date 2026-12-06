import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { StaffShell } from "./staff-shell";

let pathname = "/dashboard";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
}));

const permissions = ["patients.read", "lab.read", "beds.read"];

function renderShell() {
  return renderWithApp(<StaffShell userMenu={null}>page</StaffShell>, { permissions });
}

function nav() {
  return screen.getAllByRole("navigation", { name: "Main" })[0];
}

describe("StaffShell sidebar", () => {
  beforeEach(() => {
    pathname = "/dashboard";
  });

  it("opens one group at a time: opening a group closes the one that was open", async () => {
    const user = userEvent.setup();
    renderShell();
    const lab = within(nav()).getByRole("button", { name: "Laboratory" });
    const beds = within(nav()).getByRole("button", { name: "Wards and beds" });
    // Clear whatever an earlier test left open.
    if (lab.getAttribute("aria-expanded") === "true") await user.click(lab);
    if (beds.getAttribute("aria-expanded") === "true") await user.click(beds);
    expect(within(nav()).queryByRole("link", { name: "Lab worklist" })).not.toBeInTheDocument();

    await user.click(lab);
    expect(lab).toHaveAttribute("aria-expanded", "true");
    expect(within(nav()).getByRole("link", { name: "Lab worklist" })).toBeInTheDocument();

    await user.click(beds);
    expect(beds).toHaveAttribute("aria-expanded", "true");
    expect(lab).toHaveAttribute("aria-expanded", "false");
    expect(within(nav()).getByRole("link", { name: "Bed board" })).toBeInTheDocument();
    expect(within(nav()).queryByRole("link", { name: "Lab worklist" })).not.toBeInTheDocument();

    await user.click(beds);
    expect(beds).toHaveAttribute("aria-expanded", "false");
  });

  it("opens the group of the page you are on", () => {
    pathname = "/lab";
    renderShell();
    expect(within(nav()).getByRole("button", { name: "Laboratory" })).toHaveAttribute("aria-expanded", "true");
    expect(within(nav()).getByRole("link", { name: "Lab worklist" })).toHaveAttribute("aria-current", "page");
    expect(within(nav()).getByRole("button", { name: "Wards and beds" })).toHaveAttribute("aria-expanded", "false");
  });

  it("has no collapse-all or expand-all button, and Home is always shown", () => {
    renderShell();
    expect(within(nav()).queryByRole("button", { name: /collapse all|expand all/i })).not.toBeInTheDocument();
    expect(within(nav()).getByRole("link", { name: "Home" })).toBeInTheDocument();
  });
});
