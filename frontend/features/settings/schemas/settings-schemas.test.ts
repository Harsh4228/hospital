import { describe, expect, it } from "vitest";
import { serviceSchema } from "./settings-schemas";

const form = { code: "ECG", name: "ECG", category: "PROCEDURE", departmentId: "", taxId: "", hsnSac: "", price: "300" };

describe("serviceSchema", () => {
  it("sends the price in paise and empty choices as null", () => {
    expect(serviceSchema.parse(form)).toMatchObject({ price: 30000, departmentId: null, taxId: null, hsnSac: null });
  });

  it("takes an HSN/SAC code of 4 to 8 digits", () => {
    expect(serviceSchema.parse({ ...form, hsnSac: " 999312 " }).hsnSac).toBe("999312");
    expect(serviceSchema.safeParse({ ...form, hsnSac: "123" }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...form, hsnSac: "99A312" }).success).toBe(false);
  });
});
