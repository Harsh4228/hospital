import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { otApi } from "../api/ot-api";
import { OtSchedulePage } from "./schedule-page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/patients", () => ({
  PatientPicker: ({ onPick }: { onPick: (p: { id: string; fullName: string; mrn: string }) => void }) => (
    <button type="button" onClick={() => onPick({ id: "11111111-1111-4111-8111-111111111111", fullName: "Ravi Kumar", mrn: "MRN-1" })}>
      Pick Ravi
    </button>
  ),
}));
const staffQuery = vi.fn();
vi.mock("@/features/staff", () => ({
  useStaffList: (q: { search?: string }) => {
    staffQuery(q);
    return { isPending: false, data: { data: [{ id: "doc-1", fullName: "Dr. Meera Rao", specialty: "Surgery", department: null }] } };
  },
}));

describe("BookSurgeryDialog", () => {
  it("searches doctors on the server instead of loading only the first 100", async () => {
    const user = userEvent.setup();
    vi.spyOn(otApi, "schedule").mockResolvedValue({ date: "2026-12-06", timezone: "Asia/Kolkata", theatres: [], surgeries: [] });
    vi.spyOn(otApi, "theatres").mockResolvedValue([]);
    renderWithApp(<OtSchedulePage />, { permissions: ["ot.read", "ot.schedule"] });

    await user.click(await screen.findByRole("button", { name: /Book a surgery/ }));
    await user.click(screen.getByRole("button", { name: "Pick Ravi" }));
    expect(screen.getByText("No active theatre yet. Add one under Theatres.")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Surgeon/), "Meera");
    await vi.waitFor(() => expect(staffQuery).toHaveBeenCalledWith(expect.objectContaining({ staffType: "DOCTOR", search: "Meera" })));
  });
});
