import { describe, expect, it } from "vitest";
import { emptyStaff, staffSchema } from "./staff-schemas";

const base = { ...emptyStaff, fullName: "Meera Iyer", staffType: "DOCTOR" as const };

describe("staffSchema", () => {
  it("accepts a phone written with 0091, as the API does", () => {
    expect(staffSchema.safeParse({ ...base, phone: "0091 98765 43210" }).success).toBe(true);
    expect(staffSchema.safeParse({ ...base, phone: "12345" }).success).toBe(false);
  });

  it("keeps the email within the API's 160 characters", () => {
    expect(staffSchema.safeParse({ ...base, email: `${"a".repeat(150)}@example.org` }).success).toBe(false);
    expect(staffSchema.safeParse({ ...base, email: "meera@example.org" }).success).toBe(true);
  });

  it("needs a staff type", () => {
    expect(staffSchema.safeParse({ ...base, staffType: "" }).error?.issues[0]?.message).toBe("Choose the type of staff");
  });
});
