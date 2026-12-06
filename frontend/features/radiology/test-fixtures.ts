import type { RadiologyOrder } from "./types";

export function radiologyOrder(overrides: Partial<RadiologyOrder> = {}): RadiologyOrder {
  return {
    id: "rad-1",
    accessionNumber: "RAD-2026-000001",
    patient: { id: "patient-1", mrn: "MRN-2026-000001", fullName: "Asha Rao" },
    source: "WALK_IN",
    studyName: "X-ray chest PA view",
    modality: "XRAY",
    bodyPart: null,
    priority: "ROUTINE",
    orderingDoctorName: "Dr Mehta",
    status: "PERFORMED",
    scheduledAt: null,
    scheduledRoom: null,
    performedAt: "2026-12-06T04:00:00.000Z",
    viewerUrl: "https://pacs.example/viewer?accession=RAD-2026-000001",
    createdAt: "2026-12-06T03:30:00.000Z",
    version: 3,
    opdVisitId: null,
    admissionId: null,
    serviceId: "svc-xray",
    clinicalNotes: "Cough for two weeks",
    orderingDoctorId: "doc-1",
    performedBy: { id: "tech-1", name: "Ravi Kumar" },
    technicianNote: null,
    cancelledAt: null,
    cancelReason: null,
    billId: null,
    report: null,
    addenda: [],
    ...overrides,
  };
}

export const draftReport = {
  status: "DRAFT" as const,
  findings: "Lungs clear.",
  impression: "Normal chest radiograph.",
  reportedBy: { id: "rad-1", name: "Dr Iyer" },
  reportedAt: "2026-12-06T05:00:00.000Z",
  verifiedBy: null,
  verifiedAt: null,
};
