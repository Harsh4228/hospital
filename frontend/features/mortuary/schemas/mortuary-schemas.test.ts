import { describe, expect, it } from "vitest";
import { admitSchema, admitToBody, certificateSchema, releaseSchema, releaseToBody, updateCaseSchema } from "./mortuary-schemas";

const admit = {
  unknownDescription: "",
  timeOfDeath: "2026-12-01T10:30",
  causeOfDeath: "",
  source: "IPD_DEATH",
  isMlc: false,
  policeStation: "",
  firNumber: "",
  emergencyCaseId: "",
  chamberId: "",
  postMortemRequested: false,
};

const release = {
  receiverName: "Ravi Rao",
  receiverRelation: "Son",
  receiverIdType: "PAN",
  receiverIdNumber: "abcde 1234f",
  receiverPhone: "98765 43210",
  witnessName: "Meena",
  releasedAt: "2026-12-02T09:00",
  policeNocReference: "",
  note: "",
};

describe("mortuary schemas", () => {
  it("builds an admission body for a patient, with the time as ISO", () => {
    const body = admitToBody(admitSchema.parse(admit), "p1");
    expect(body).toMatchObject({ patientId: "p1", unknownDescription: null, chamberId: null, emergencyCaseId: null, isMlc: false });
    expect(body.timeOfDeath).toBe(new Date("2026-12-01T10:30").toISOString());
  });

  it("needs the police station for a medico-legal case, and no future time of death", () => {
    expect(admitSchema.safeParse({ ...admit, isMlc: true }).success).toBe(false);
    expect(admitSchema.safeParse({ ...admit, isMlc: true, policeStation: "Kotwali" }).success).toBe(true);
    expect(admitSchema.safeParse({ ...admit, timeOfDeath: "2999-01-01T00:00" }).success).toBe(false);
  });

  it("cleans the receiver's ID and phone", () => {
    const body = releaseToBody(releaseSchema(false).parse(release));
    expect(body).toMatchObject({ receiverIdNumber: "ABCDE1234F", receiverPhone: "9876543210", policeNocReference: null });
  });

  it("needs the police NOC to release a medico-legal body", () => {
    expect(releaseSchema(true).safeParse(release).success).toBe(false);
    expect(releaseSchema(true).safeParse({ ...release, policeNocReference: "NOC/12" }).success).toBe(true);
  });

  it("will not mark a post-mortem done unless requested", () => {
    const base = { causeOfDeath: "", isMlc: false, policeStation: "", firNumber: "", postMortemRequested: false, postMortemDone: true };
    expect(updateCaseSchema.safeParse(base).success).toBe(false);
    expect(updateCaseSchema.safeParse({ ...base, postMortemRequested: true }).success).toBe(true);
  });

  it("needs the immediate cause and the certifying doctor", () => {
    expect(certificateSchema.safeParse({ immediateCause: "", immediateInterval: "", antecedentCause: "", antecedentInterval: "", underlyingCause: "", underlyingInterval: "", otherConditions: "", mannerOfDeath: "NATURAL", certifyingDoctorName: "" }).success).toBe(false);
  });
});
