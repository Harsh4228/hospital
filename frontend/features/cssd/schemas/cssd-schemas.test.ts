import { describe, expect, it } from "vitest";
import { setState } from "../types";
import { contentsToText, cycleSchema, issueSchema, parseContents, resultsSchema, setSchema, toLocalInput, toResultsBody, toSetBody } from "./cssd-schemas";

describe("setSchema", () => {
  const base = { code: "lap-01", name: "Laparotomy set", contents: "2 x Mayo scissors\nNeedle holder\n\n", departmentId: "", sterileDays: "30", isActive: true };

  it("parses contents lines, days as a number, an upper-case code", () => {
    const body = toSetBody(setSchema.parse(base));
    expect(body.contents).toEqual([
      { name: "Mayo scissors", quantity: 2 },
      { name: "Needle holder", quantity: 1 },
    ]);
    expect(body).toMatchObject({ code: "LAP-01", sterileDays: 30, departmentId: null });
  });

  it("round-trips contents to text", () => {
    expect(parseContents(contentsToText([{ name: "Forceps", quantity: 4 }, { name: "Tray", quantity: 1 }]))).toEqual([
      { name: "Forceps", quantity: 4 },
      { name: "Tray", quantity: 1 },
    ]);
  });

  it("refuses sterile days out of range and a missing name", () => {
    expect(setSchema.safeParse({ ...base, sterileDays: "0" }).success).toBe(false);
    expect(setSchema.safeParse({ ...base, sterileDays: "400" }).success).toBe(false);
    expect(setSchema.safeParse({ ...base, sterileDays: "abc" }).success).toBe(false);
    expect(setSchema.safeParse({ ...base, name: "" }).success).toBe(false);
  });

  it("refuses a quantity over the API's 500", () => {
    expect(setSchema.safeParse({ ...base, contents: "501 x Swabs" }).success).toBe(false);
    expect(setSchema.safeParse({ ...base, contents: "500 x Swabs" }).success).toBe(true);
  });
});

describe("issueSchema", () => {
  it("needs a department; empty note is null", () => {
    expect(issueSchema.safeParse({ departmentId: "", note: "" }).success).toBe(false);
    expect(issueSchema.parse({ departmentId: "d1", note: " " })).toEqual({ departmentId: "d1", note: null });
  });
});

describe("cycleSchema", () => {
  const base = { sterilizerName: "Autoclave 1", loadNumber: "L-7", method: "STEAM", setIds: ["s1"], note: "" } as const;
  it("needs at least one set and a method", () => {
    expect(cycleSchema.safeParse(base).success).toBe(true);
    expect(cycleSchema.safeParse({ ...base, setIds: [] }).success).toBe(false);
    expect(cycleSchema.safeParse({ ...base, method: "BOIL" }).success).toBe(false);
    expect(cycleSchema.safeParse({ ...base, setIds: Array.from({ length: 51 }, (_, i) => `s${i}`) }).success).toBe(false);
  });
});

describe("resultsSchema", () => {
  const before = { version: 2, chemicalResult: "PASS", biologicalResult: "PENDING", endedAt: "2026-12-06T05:00:00.000Z" };
  it("sends only the results that changed", () => {
    const v = resultsSchema.parse({ chemicalResult: "PASS", biologicalResult: "FAIL", endedAt: "", note: "" });
    expect(toResultsBody(v, before)).toEqual({ version: 2, biologicalResult: "FAIL", note: null });
  });
  it("sends a new end time as an instant", () => {
    const v = resultsSchema.parse({ chemicalResult: "PENDING", biologicalResult: "PENDING", endedAt: "2026-12-06T10:30", note: "" });
    expect(toResultsBody(v, { ...before, chemicalResult: "PENDING", endedAt: null }).endedAt).toMatch(/Z$/);
  });
  it("treats a locked (absent) result as unchanged", () => {
    const v = resultsSchema.parse({ biologicalResult: "PASS", endedAt: "", note: "" });
    expect(toResultsBody(v, before)).toEqual({ version: 2, biologicalResult: "PASS", note: null });
  });
  it("does not resend a saved end time that has seconds", () => {
    const saved = { ...before, endedAt: "2026-12-06T05:00:42.123Z" };
    const v = resultsSchema.parse({ biologicalResult: "PASS", endedAt: toLocalInput(saved.endedAt), note: "" });
    expect(toResultsBody(v, saved)).toEqual({ version: 2, biologicalResult: "PASS", note: null });
  });
  it("refuses an unknown result", () => {
    expect(resultsSchema.safeParse({ chemicalResult: "OK", biologicalResult: "PENDING", endedAt: "", note: "" }).success).toBe(false);
  });
});

describe("setState", () => {
  it("shows a recalled set still out as critical, expired as a warning", () => {
    expect(setState({ status: "NEEDS_REPROCESSING", expired: false, issuedTo: { id: "d", name: "Main OT" } })).toEqual({ label: "Recalled: fetch from Main OT", tone: "critical" });
    expect(setState({ status: "NEEDS_REPROCESSING", expired: false, issuedTo: null }).tone).toBe("warning");
    expect(setState({ status: "AVAILABLE", expired: true, issuedTo: null })).toEqual({ label: "Expired", tone: "warning" });
    expect(setState({ status: "AVAILABLE", expired: false, issuedTo: null }).label).toBe("Sterile");
  });
});
