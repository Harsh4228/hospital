import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { staffApi } from "../api/staff-api";
import type { StaffProfile } from "../types";
import { StaffFormDialog } from "./staff-form-dialog";

const usersQueries: { search?: string; pageSize: number }[] = [];
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/settings", () => ({ useActiveDepartments: () => ({ isPending: false, data: { data: [] } }) }));
vi.mock("@/features/auth", () => ({
  roleNames: () => "Doctor",
  useUsers: (query: { search?: string; pageSize: number }) => {
    usersQueries.push(query);
    const found = query.search === "meera" ? [{ id: "user-140", fullName: "Meera Iyer", email: "meera@example.org", roles: [] }] : [];
    return { isPending: false, data: { data: found } };
  },
}));

const staff: StaffProfile = {
  id: "staff-1",
  version: 3,
  fullName: "Meera Iyer",
  staffType: "DOCTOR",
  staffCode: null,
  designation: null,
  departmentId: null,
  department: null,
  specialty: null,
  qualifications: null,
  registrationNumber: null,
  hprId: null,
  phone: null,
  email: null,
  userId: null,
  joinedOn: null,
  isActive: true,
  user: null,
  fees: [],
  schedule: [],
  upcomingLeave: [],
};

describe("StaffFormDialog", () => {
  it("searches login accounts on the server, so one past the first page can be linked", async () => {
    const update = vi.spyOn(staffApi, "update").mockResolvedValue({ ...staff, userId: "user-140" });
    renderWithApp(<StaffFormDialog staff={staff} open onClose={() => {}} />, { permissions: ["staff.manage", "users.read"] });

    const user = userEvent.setup();
    await user.type(screen.getByRole("combobox", { name: /Login account/ }), "meera");
    await vi.waitFor(() => expect(usersQueries.some((q) => q.search === "meera")).toBe(true));
    expect(usersQueries.every((q) => q.pageSize <= 100)).toBe(true);
    await user.click(await screen.findByRole("option", { name: /Meera Iyer/ }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await vi.waitFor(() => expect(update).toHaveBeenCalledWith("staff-1", expect.objectContaining({ userId: "user-140", version: 3 })));
  });
});
