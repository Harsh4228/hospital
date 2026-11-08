import { describe, expect, it } from "vitest";
import { formatAge, formatClock12, formatDateTime, formatDateTime12, formatDay, formatMoney, formatPhone, formatRate, minorToInput, parseMoneyToMinor } from "./format";

describe("money", () => {
  it("shows paise as rupees in the Indian format", () => {
    expect(formatMoney(12345678)).toBe("₹1,23,456.78");
    expect(formatMoney(0)).toBe("₹0.00");
  });

  it("reads typed amounts into paise and rejects anything else", () => {
    expect(parseMoneyToMinor("300")).toBe(30000);
    expect(parseMoneyToMinor(" 45.5 ")).toBe(4550);
    expect(parseMoneyToMinor("45.05")).toBe(4505);
    expect(parseMoneyToMinor("45.555")).toBeNull();
    expect(parseMoneyToMinor("-1")).toBeNull();
    expect(parseMoneyToMinor("1,000")).toBeNull();
    expect(parseMoneyToMinor("")).toBeNull();
  });

  it("round-trips through the input format", () => {
    expect(minorToInput(4550)).toBe("45.50");
    expect(parseMoneyToMinor(minorToInput(4550))).toBe(4550);
  });

  it("shows tax rates from basis points", () => {
    expect(formatRate(1800)).toBe("18%");
    expect(formatRate(250)).toBe("2.5%");
  });
});

describe("dates", () => {
  it("shows staff times in 24h, in the hospital's time zone", () => {
    // 21 Oct 2026 04:11 UTC is 09:41 in India.
    expect(formatDateTime("2026-10-21T04:11:00Z", "Asia/Kolkata")).toBe("21 Oct 2026 09:41");
    expect(formatDateTime(null)).toBe("—");
  });

  it("shows 12-hour times for patient pages", () => {
    expect(formatClock12("09:41")).toBe("9:41 am");
    expect(formatClock12("00:05")).toBe("12:05 am");
    expect(formatClock12("12:00")).toBe("12:00 pm");
    expect(formatClock12("18:30")).toBe("6:30 pm");
    expect(formatDateTime12("2026-10-21T04:11:00Z", "Asia/Kolkata")).toBe("21 Oct 2026 9:41 am");
  });

  it("shows date-only values without shifting the day", () => {
    expect(formatDay("1984-03-14")).toBe("14 Mar 1984");
    expect(formatDay(undefined)).toBe("—");
  });

  it("gives age in years, months under 2 years, days under a month", () => {
    const today = new Date("2026-10-30T10:00:00");
    expect(formatAge("1984-03-14", today)).toBe("42 y");
    expect(formatAge("2025-06-01", today)).toBe("16 mo");
    expect(formatAge("2026-10-20", today)).toBe("10 d");
  });
});

describe("formatPhone", () => {
  it("groups Indian mobiles and leaves other numbers as stored", () => {
    expect(formatPhone("9876543210")).toBe("98765 43210");
    expect(formatPhone("02226543210")).toBe("02226543210");
    expect(formatPhone(null)).toBe("—");
  });
});
