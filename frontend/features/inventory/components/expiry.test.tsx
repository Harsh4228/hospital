import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { daysUntil, Expiry } from "./expiry";

const today = "2026-10-30";

describe("daysUntil", () => {
  it("counts whole days, negative once past", () => {
    expect(daysUntil("2026-11-09", today)).toBe(10);
    expect(daysUntil(today, today)).toBe(0);
    expect(daysUntil("2026-10-29", today)).toBe(-1);
  });
});

describe("Expiry", () => {
  it("says the state in words, never colour alone", () => {
    const { rerender } = render(<Expiry date="2026-10-29" today={today} />);
    expect(screen.getByText("Expired")).toBeInTheDocument();
    expect(screen.getByText("29 Oct 2026")).toBeInTheDocument();

    rerender(<Expiry date={today} today={today} />);
    expect(screen.getByText("Expires today")).toBeInTheDocument();

    rerender(<Expiry date="2026-11-20" today={today} />);
    expect(screen.getByText("21 days left")).toBeInTheDocument();
  });

  it("shows no warning for distant or missing expiry dates", () => {
    const { rerender } = render(<Expiry date="2027-06-01" today={today} />);
    expect(screen.getByText("1 Jun 2027")).toBeInTheDocument();
    expect(screen.queryByText(/left|Expired/)).not.toBeInTheDocument();

    rerender(<Expiry date={null} today={today} />);
    expect(screen.getByText("No expiry")).toBeInTheDocument();
  });
});
