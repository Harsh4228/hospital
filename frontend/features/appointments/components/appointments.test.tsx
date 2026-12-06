import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { appointmentsApi } from "../api/appointments-api";
import { bookingSchema, bookingToBody } from "../schemas/appointment-schemas";
import { appointment, doctorSlots } from "../test-fixtures";
import { AppointmentsTable } from "./appointments-table";
import { SlotPicker } from "./slot-picker";

describe("bookingSchema", () => {
  const form = { kind: "SCHEDULED", date: "2026-11-02", doctorId: "doc-1", time: "09:15", visitType: "NEW", reason: " Fever ", note: "", channel: "PHONE", mode: "IN_PERSON", videoLink: "", notifyPatient: true } as const;

  it("needs a time for a booked visit, but sends none for a walk-in", () => {
    expect(bookingSchema.safeParse({ ...form, time: "" }).error?.issues[0]).toMatchObject({ path: ["time"], message: "Choose a time" });
    const walkIn = bookingSchema.parse({ ...form, kind: "WALK_IN" });
    expect(bookingToBody(walkIn, "patient-1")).toEqual({ patientId: "patient-1", doctorId: "doc-1", date: "2026-11-02", time: null, kind: "WALK_IN", visitType: "NEW", reason: "Fever", note: null, channel: "WALK_IN", mode: "IN_PERSON", videoLink: null, notifyPatient: false });
  });
});

describe("SlotPicker", () => {
  it("offers free slots and says why the others cannot be chosen", async () => {
    vi.spyOn(appointmentsApi, "getSlots").mockResolvedValue(doctorSlots());
    const onChange = vi.fn();
    renderWithApp(<SlotPicker doctorId="doc-1" date="2026-11-02" value="" onChange={onChange} />);
    expect(await screen.findByText("2 of 3 slots free · OPD 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /09:00/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /09:00/ })).toHaveTextContent("Booked");
    await userEvent.setup().click(screen.getByRole("button", { name: /09:15/ }));
    expect(onChange).toHaveBeenCalledWith("09:15");
  });

  it("says when the doctor is on leave", async () => {
    vi.spyOn(appointmentsApi, "getSlots").mockResolvedValue(doctorSlots({ doctor: { ...doctorSlots().doctor, onLeave: true } }));
    renderWithApp(<SlotPicker doctorId="doc-1" date="2026-11-02" value="" onChange={vi.fn()} />);
    expect(await screen.findByText("Dr Meera Iyer is on leave that day.")).toBeInTheDocument();
  });
});

describe("AppointmentsTable", () => {
  const render = (rows: ReturnType<typeof appointment>[], permissions: string[]) =>
    renderWithApp(<AppointmentsTable caption="Queue" appointments={rows} emptyMessage="None" />, { permissions });

  it("shows the token, time or walk-in, and the state in words", () => {
    render([appointment(), appointment({ id: "appt-2", kind: "WALK_IN", time: null, startAt: null, tokenNumber: 3, status: "CHECKED_IN" })], ["appointments.read"]);
    const walkIn = screen.getByRole("row", { name: /Walk-in/ });
    expect(within(walkIn).getByText("Waiting")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /09:15/ })).getByText("Booked")).toBeInTheDocument();
    // Read-only staff get no buttons.
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("lets the desk check a patient in, with the version it loaded", async () => {
    const change = vi.spyOn(appointmentsApi, "changeStatus").mockResolvedValue(appointment({ status: "CHECKED_IN" }));
    render([appointment()], ["appointments.read", "appointments.book"]);
    expect(screen.queryByRole("button", { name: "Call in" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Check in" }));
    await vi.waitFor(() => expect(change).toHaveBeenCalledWith("appt-1", { status: "CHECKED_IN", reason: null, version: 1 }, expect.any(String)));
  });

  it("lets the doctor call in the waiting patient and complete the visit", async () => {
    const change = vi.spyOn(appointmentsApi, "changeStatus").mockResolvedValue(appointment({ status: "IN_CONSULTATION" }));
    const { rerender } = render([appointment({ status: "CHECKED_IN" })], ["appointments.read", "appointments.consult"]);
    expect(screen.queryByRole("button", { name: "Check in" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Call in" }));
    await vi.waitFor(() => expect(change).toHaveBeenCalledWith("appt-1", expect.objectContaining({ status: "IN_CONSULTATION" }), expect.any(String)));
    rerender(<AppointmentsTable caption="Queue" appointments={[appointment({ status: "IN_CONSULTATION", version: 2 })]} emptyMessage="None" />);
    expect(screen.getByRole("button", { name: "Complete visit" })).toBeInTheDocument();
  });

  it("cancels only with a reason", async () => {
    const change = vi.spyOn(appointmentsApi, "changeStatus").mockResolvedValue(appointment({ status: "CANCELLED" }));
    render([appointment()], ["appointments.read", "appointments.book"]);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel appointment" }));
    expect(await within(dialog).findByText("Give the reason")).toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/Reason/), "Patient called");
    await user.click(within(dialog).getByRole("button", { name: "Cancel appointment" }));
    await vi.waitFor(() => expect(change).toHaveBeenCalledWith("appt-1", { status: "CANCELLED", reason: "Patient called", version: 1 }, expect.any(String)));
  });

  it("moves a booked visit to a free slot", async () => {
    vi.spyOn(appointmentsApi, "getSlots").mockResolvedValue(doctorSlots());
    const move = vi.spyOn(appointmentsApi, "reschedule").mockResolvedValue(appointment({ time: "09:30" }));
    render([appointment()], ["appointments.read", "appointments.book"]);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Move" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Move appointment" })).toBeDisabled();
    await user.click(await within(dialog).findByRole("button", { name: /09:30/ }));
    await user.click(within(dialog).getByRole("button", { name: "Move appointment" }));
    await vi.waitFor(() => expect(move).toHaveBeenCalledWith("appt-1", { date: "2026-11-02", time: "09:30", version: 1 }, expect.any(String)));
  });
});
