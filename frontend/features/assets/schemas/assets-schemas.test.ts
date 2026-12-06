import { describe, expect, it } from "vitest";
import { assetSchema, assetToBody, calibrationSchema, resolveSchema, resolveToBody, scheduleSchema, visitSchema, visitToBody } from "./assets-schemas";

const asset = {
  name: " Ventilator ",
  category: "MEDICAL_EQUIPMENT",
  make: "",
  model: "",
  serialNumber: "SN-1",
  departmentId: "",
  location: "",
  supplier: "",
  purchaseDate: "2026-01-01",
  cost: "1250000.50",
  salvage: "",
  usefulLifeYears: "10",
  warrantyEndsOn: "",
  amcEndsOn: "",
};

describe("assets schemas", () => {
  it("turns rupees into paise and blanks into null", () => {
    const body = assetToBody(assetSchema.parse(asset));
    expect(body).toMatchObject({ name: "Ventilator", make: null, departmentId: null, costPaise: 125_000_050, salvagePaise: 0, usefulLifeYears: 10, warrantyEndsOn: null });
  });

  it("refuses a salvage value above the cost, and a bad amount", () => {
    expect(assetSchema.safeParse({ ...asset, salvage: "2000000" }).success).toBe(false);
    expect(assetSchema.safeParse({ ...asset, cost: "12,00" }).success).toBe(false);
  });

  it("splits the checklist by line", () => {
    expect(scheduleSchema.parse({ title: "Quarterly PM", frequencyDays: "90", nextDueOn: "2027-01-01", checklist: "Filters\n\n Alarms " })).toEqual({
      title: "Quarterly PM",
      frequencyDays: 90,
      nextDueOn: "2027-01-01",
      checklist: ["Filters", "Alarms"],
    });
  });

  it("builds visit and resolve bodies with the version", () => {
    expect(visitToBody(visitSchema.parse({ doneOn: "2026-12-05", results: [{ item: "Filters", ok: true }], vendor: "", cost: "500", notes: "" }), 3)).toEqual({
      version: 3,
      doneOn: "2026-12-05",
      results: [{ item: "Filters", ok: true }],
      vendor: null,
      costPaise: 50_000,
      notes: null,
    });
    expect(resolveToBody(resolveSchema.parse({ resolution: "Replaced sensor", vendor: "MedServe", cost: "2500" }), 2)).toEqual({ version: 2, resolution: "Replaced sensor", vendor: "MedServe", costPaise: 250_000 });
  });

  it("needs the calibration due after it was done", () => {
    expect(calibrationSchema.safeParse({ calibratedOn: "2026-12-01", dueOn: "2026-11-01", agency: "", certificateNumber: "", result: "PASS", notes: "" }).success).toBe(false);
  });
});
