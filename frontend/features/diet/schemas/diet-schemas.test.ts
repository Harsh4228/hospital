import { describe, expect, it } from "vitest";
import { dietOrderSchema, dietOrderToBody, dietTypeSchema, dietTypeToBody, stopReasonSchema } from "./diet-schemas";

describe("diet schemas", () => {
  it("sends the daily charge in paise, blank as not charged", () => {
    const input = { name: " Diabetic ", description: "", dailyCharge: "150.50", isActive: true };
    const v = dietTypeSchema.parse(input);
    expect(dietTypeToBody(v)).toEqual({ name: "Diabetic", description: null, dailyChargeMinor: 15050, serviceId: null, isActive: true });
    expect(dietTypeSchema.parse({ ...input, dailyCharge: "" }).dailyCharge).toBeNull();
    expect(dietTypeSchema.safeParse({ ...input, dailyCharge: "1.234" }).success).toBe(false);
  });

  it("builds an order body with meals in day order and ISO times", () => {
    const v = dietOrderSchema.parse({ dietTypeId: "t1", texture: "SOFT", restrictions: " Low salt ", meals: ["DINNER", "BREAKFAST"], startAt: "2026-12-06T08:00", endAt: "", notes: "" });
    expect(dietOrderToBody(v)).toEqual({
      dietTypeId: "t1",
      texture: "SOFT",
      restrictions: "Low salt",
      meals: ["BREAKFAST", "DINNER"],
      startAt: new Date("2026-12-06T08:00").toISOString(),
      endAt: null,
      notes: null,
    });
  });

  it("needs a diet and an end after the start", () => {
    const base = { dietTypeId: "t1", texture: "NORMAL", restrictions: "", meals: [], startAt: "2026-12-06T08:00", endAt: "2026-12-06T07:00", notes: "" };
    expect(dietOrderSchema.safeParse(base).success).toBe(false);
    expect(dietOrderSchema.safeParse({ ...base, endAt: "", dietTypeId: "" }).success).toBe(false);
    expect(dietOrderSchema.safeParse({ ...base, endAt: "" }).success).toBe(true);
  });

  it("needs a stop reason", () => {
    expect(stopReasonSchema.safeParse({ reason: "ok" }).success).toBe(false);
  });
});
