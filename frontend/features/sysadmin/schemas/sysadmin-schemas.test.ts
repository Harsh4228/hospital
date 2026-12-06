import { describe, expect, it } from "vitest";
import { announcementSchema, announcementToBody, backupSchema, backupToBody } from "./sysadmin-schemas";

const base = { kind: "MAINTENANCE", title: " Server upgrade ", message: "The app is down for 30 minutes.", severity: "WARNING", startsAt: "2026-12-07T22:00", endsAt: "2026-12-07T22:30", audience: "" };

describe("sysadmin schemas", () => {
  it("builds an announcement body with ISO times and unique role keys", () => {
    const body = announcementToBody(announcementSchema.parse({ ...base, audience: "nurse, doctor,nurse, " }));
    expect(body).toEqual({
      kind: "MAINTENANCE",
      title: "Server upgrade",
      message: "The app is down for 30 minutes.",
      severity: "WARNING",
      startsAt: new Date("2026-12-07T22:00").toISOString(),
      endsAt: new Date("2026-12-07T22:30").toISOString(),
      audienceRoleKeys: ["nurse", "doctor"],
    });
  });

  it("allows no end, and refuses an end before the start", () => {
    expect(announcementToBody(announcementSchema.parse({ ...base, endsAt: "" })).endsAt).toBeNull();
    expect(announcementSchema.safeParse({ ...base, endsAt: "2026-12-07T21:00" }).success).toBe(false);
    expect(announcementSchema.safeParse({ ...base, title: "" }).success).toBe(false);
  });

  it("builds a backup body", () => {
    const v = backupSchema.parse({ ranAt: "2026-12-06T01:00", type: "FULL", status: "SUCCESS", sizeMb: "2048", location: " s3://b ", note: "" });
    expect(backupToBody(v)).toEqual({ ranAt: new Date("2026-12-06T01:00").toISOString(), type: "FULL", status: "SUCCESS", sizeMb: 2048, location: "s3://b", note: null });
    expect(backupSchema.safeParse({ ...v, ranAt: "2026-12-06T01:00", sizeMb: "2.5", location: "", note: "" }).success).toBe(false);
  });
});
