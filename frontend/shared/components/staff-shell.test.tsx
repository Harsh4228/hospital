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
    window.localStorage.clear();
    pathname = "/dashboard";
  });

  it("collapses and expands a group from its header, and remembers it", async () => {
    const user = userEvent.setup();
    renderShell();
    const header = within(nav()).getByRole("button", { name: "Laboratory" });
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(within(nav()).getByRole("link", { name: "Lab worklist" })).toBeInTheDocument();

    await user.click(header);
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(within(nav()).queryByRole("link", { name: "Lab worklist" })).not.toBeInTheDocument();
    expect(window.localStorage.getItem("hospital.sidebar.collapsed")).toContain("Laboratory");

    await user.click(header);
    expect(within(nav()).getByRole("link", { name: "Lab worklist" })).toBeInTheDocument();
  });

  it("keeps the active page's group open even when it was collapsed", async () => {
    window.localStorage.setItem("hospital.sidebar.collapsed", JSON.stringify(["Laboratory", "Wards and beds"]));
    pathname = "/lab";
    renderShell();
    expect(within(nav()).getByRole("button", { name: "Laboratory" })).toHaveAttribute("aria-expanded", "true");
    expect(within(nav()).getByRole("link", { name: "Lab worklist" })).toHaveAttribute("aria-current", "page");
    expect(within(nav()).getByRole("button", { name: "Wards and beds" })).toHaveAttribute("aria-expanded", "false");
    expect(within(nav()).queryByRole("link", { name: "Bed board" })).not.toBeInTheDocument();
  });

  it("collapses and expands every group at once", async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(within(nav()).getByRole("button", { name: "Collapse all" }));
    expect(within(nav()).queryByRole("link", { name: "Lab worklist" })).not.toBeInTheDocument();
    expect(within(nav()).getByRole("link", { name: "Home" })).toBeInTheDocument();
    await user.click(within(nav()).getByRole("button", { name: "Expand all" }));
    expect(within(nav()).getByRole("link", { name: "Bed board" })).toBeInTheDocument();
  });
});
