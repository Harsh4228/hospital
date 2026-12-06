import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Toaster } from "@/shared/components/toaster";
import { ApiError } from "@/shared/lib/api-client";
import { todayIn } from "@/shared/lib/format";
import { renderWithApp } from "@/shared/test/render";
import { hrApi } from "../api/hr-api";
import type { HrAttendance, HrMonthAttendance } from "../types";
import { attendanceToast, MyAttendanceCard } from "./attendance-page";

const TZ = "Asia/Kolkata";

function month(attendance: HrAttendance | null): HrMonthAttendance {
  const today = todayIn(TZ);
  return {
    staffId: "staff-1",
    staffName: "Asha Nurse",
    month: today.slice(0, 7),
    days: [{ date: today, status: attendance ? "PRESENT" : "OFF", shifts: [], attendance, leaveType: null }],
    summary: { present: attendance ? 1 : 0, halfDay: 0, absent: 0, onLeave: 0, off: attendance ? 0 : 1 },
  };
}

const record = (o: Partial<HrAttendance> = {}): HrAttendance => ({
  id: "att-1",
  staffId: "staff-1",
  workDate: todayIn(TZ),
  checkInAt: new Date(Date.now() - 60_000).toISOString(),
  checkOutAt: null,
  source: "SELF",
  note: null,
  version: 1,
  ...o,
});

describe("attendanceToast", () => {
  it("gives the 24h local time, and the hours worked on check-out", () => {
    const a = record({ checkInAt: "2026-12-06T04:11:00Z", checkOutAt: "2026-12-06T12:35:00Z" });
    expect(attendanceToast(a, "in", TZ)).toBe("Checked in at 09:41");
    expect(attendanceToast(a, "out", TZ)).toBe("Checked out at 18:05, 8 h 24 min");
    expect(attendanceToast(a, "out", TZ, "Asha Nurse")).toBe("Asha Nurse checked out at 18:05, 8 h 24 min");
  });
});

describe("MyAttendanceCard", () => {
  it("checks in, shows a toast with the time, and switches to Check out", async () => {
    let current: HrAttendance | null = null;
    vi.spyOn(hrApi, "selfMonth").mockImplementation(async () => month(current));
    const checkIn = vi.spyOn(hrApi, "selfCheckIn").mockImplementation(async () => {
      current = record();
      return current;
    });
    renderWithApp(
      <>
        <MyAttendanceCard />
        <Toaster />
      </>,
      { permissions: ["hr.attendance.self"] },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Check in" }));
    expect(checkIn).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/^Checked in at \d{2}:\d{2}$/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Check out" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Check in" })).not.toBeInTheDocument();
  });

  it("shows done for today after checking out", async () => {
    vi.spyOn(hrApi, "selfMonth").mockResolvedValue(month(record({ checkOutAt: new Date().toISOString() })));
    renderWithApp(<MyAttendanceCard />, { permissions: ["hr.attendance.self"] });
    expect(await screen.findByText(/Done for today/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Check (in|out)/ })).not.toBeInTheDocument();
  });

  it("explains a login that is not linked to a staff profile", async () => {
    vi.spyOn(hrApi, "selfMonth").mockRejectedValue(new ApiError(422, { code: "NO_STAFF_PROFILE", message: "Your login is not linked to a staff profile. Ask HR to link it.", details: null }));
    renderWithApp(<MyAttendanceCard />, { permissions: ["hr.attendance.self"] });
    expect(await screen.findByText("No staff profile linked")).toBeInTheDocument();
  });
});
