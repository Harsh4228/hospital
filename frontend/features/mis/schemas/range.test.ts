import { describe, expect, it } from "vitest";
import { rangeError, rangeSchema } from "./range";

describe("rangeSchema", () => {
  it("accepts a range in order", () => {
    expect(rangeSchema.safeParse({ from: "2026-11-01", to: "2026-11-30" }).success).toBe(true);
    expect(rangeError({ from: "2026-11-01", to: "2026-11-01" })).toBeNull();
  });

  it("rejects a reversed range, a missing date and a range over 366 days", () => {
    expect(rangeError({ from: "2026-11-02", to: "2026-11-01" })).toBe("The end date must be on or after the start date.");
    expect(rangeError({ from: "", to: "2026-11-01" })).toBe("Enter a date");
    expect(rangeError({ from: "2025-01-01", to: "2026-11-01" })).toBe("Choose a range of at most 366 days.");
  });
});
