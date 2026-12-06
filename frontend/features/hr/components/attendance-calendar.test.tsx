import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import type { HrMonthAttendance } from "../types";
import { AttendanceCalendar, monthWeeks, shiftMonth } from "./attendance-calendar";

const day = (date: string, status: HrMonthAttendance["days"][number]["status"], extra: Partial<HrMonthAttendance["days"][number]> = {}) => ({
  date,
  status,
  shifts: [],
  attendance: null,
  leaveType: null,
  ...extra,
});

const data: HrMonthAttendance = {
  staffId: "staff-1",
  staffName: "Asha Nurse",
  month: "2026-12",
  days: [
    day("2026-12-01", "PRESENT", {
      attendance: { id: "a1", staffId: "staff-1", workDate: "2026-12-01", checkInAt: "2026-12-01T03:30:00Z", checkOutAt: "2026-12-01T11:30:00Z", source: "SELF", note: null, version: 1 },
    }),
    day("2026-12-02", "HALF_DAY"),
    day("2026-12-03", "ABSENT", { shifts: ["Morning"] }),
    day("2026-12-04", "LEAVE", { leaveType: "Casual leave" }),
  ],
  summary: { present: 1, halfDay: 1, absent: 1, onLeave: 1, off: 27 },
};

describe("monthWeeks and shiftMonth", () => {
  it("lays a month out in Sunday-first weeks", () => {
    const weeks = monthWeeks("2026-12"); // 1 Dec 2026 is a Tuesday
    expect(weeks[0]).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });

  it("moves across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});

describe("AttendanceCalendar", () => {
  it("shows each day's status in the grid, with times and leave type", () => {
    renderWithApp(<AttendanceCalendar month="2026-12" onMonthChange={() => {}} today="2026-12-06" timeZone="Asia/Kolkata" data={data} loading={false} />);
    const grid = screen.getByRole("table", { name: /Attendance for December 2026/ });
    expect(within(grid).getByText("Present")).toBeInTheDocument();
    expect(within(grid).getByText("Half day")).toBeInTheDocument();
    expect(within(grid).getByText("Absent")).toBeInTheDocument();
    expect(within(grid).getByText("Casual leave")).toBeInTheDocument();
    expect(within(grid).getByText("09:00–17:00")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Month summary" })).toHaveTextContent("Half day 1");
  });

  it("moves to the previous and next month", async () => {
    const user = userEvent.setup();
    const onMonthChange = vi.fn();
    renderWithApp(<AttendanceCalendar month="2026-12" onMonthChange={onMonthChange} today="2026-12-06" timeZone="Asia/Kolkata" data={data} loading={false} />);
    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(onMonthChange).toHaveBeenCalledWith("2027-01");
    await user.click(screen.getByRole("button", { name: "Previous month" }));
    expect(onMonthChange).toHaveBeenCalledWith("2026-11");
  });
});

describe("AttendanceCalendar day details", () => {
  it("opens a day's check-in, check-out and hours when clicked", async () => {
    const user = userEvent.setup();
    renderWithApp(<AttendanceCalendar month="2026-12" onMonthChange={() => {}} today="2026-12-06" timeZone="Asia/Kolkata" data={data} loading={false} />);
    await user.click(screen.getByRole("button", { name: /1 Dec 2026, Present/ }));
    const details = screen.getByRole("region", { name: "Details for 1 Dec 2026" });
    expect(details).toHaveTextContent("Checked in09:00");
    expect(details).toHaveTextContent("Checked out17:00");
    expect(details).toHaveTextContent("Worked8 h 00 min");
  });
});
