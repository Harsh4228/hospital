// Response types of the mortuary module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export type ChamberStatus = "FREE" | "OCCUPIED" | "MAINTENANCE";
export const CHAMBER_STATUS: Record<ChamberStatus, { label: string; tone: Tone }> = {
  FREE: { label: "Free", tone: "success" },
  OCCUPIED: { label: "Occupied", tone: "primary" },
  MAINTENANCE: { label: "Maintenance", tone: "neutral" },
};

export const CASE_SOURCES = ["IPD_DEATH", "EMERGENCY", "BROUGHT_DEAD"] as const;
export type CaseSource = (typeof CASE_SOURCES)[number];
export const SOURCE_LABELS: Record<CaseSource, string> = { IPD_DEATH: "Death in ward (IPD)", EMERGENCY: "Death in emergency", BROUGHT_DEAD: "Brought dead" };

export type CaseStatus = "IN_STORAGE" | "RELEASED";
export const CASE_STATUS: Record<CaseStatus, { label: string; tone: Tone }> = {
  IN_STORAGE: { label: "In storage", tone: "info" },
  RELEASED: { label: "Released", tone: "neutral" },
};

export const RECEIVER_ID_TYPES = ["AADHAAR", "PAN", "VOTER_ID", "PASSPORT", "DRIVING_LICENCE", "OTHER"] as const;
export type ReceiverIdType = (typeof RECEIVER_ID_TYPES)[number];
export const ID_TYPE_LABELS: Record<ReceiverIdType, string> = {
  AADHAAR: "Aadhaar",
  PAN: "PAN",
  VOTER_ID: "Voter ID",
  PASSPORT: "Passport",
  DRIVING_LICENCE: "Driving licence",
  OTHER: "Other",
};

export const MANNERS_OF_DEATH = ["NATURAL", "ACCIDENT", "SUICIDE", "HOMICIDE", "PENDING_INVESTIGATION"] as const;
export type MannerOfDeath = (typeof MANNERS_OF_DEATH)[number];
export const MANNER_LABELS: Record<MannerOfDeath, string> = {
  NATURAL: "Natural",
  ACCIDENT: "Accident",
  SUICIDE: "Suicide",
  HOMICIDE: "Homicide",
  PENDING_INVESTIGATION: "Pending investigation",
};

export interface MortuaryChamber {
  id: string;
  code: string;
  status: ChamberStatus;
  note: string | null;
  occupant: {
    caseId: string;
    caseNumber: string;
    displayName: string;
    admittedAt: string;
    daysInStorage: number;
    isMlc: boolean;
    postMortemRequested: boolean;
    postMortemDone: boolean;
  } | null;
  version: number;
}

export interface MortuaryRelease {
  releasedAt: string;
  receiverName: string;
  receiverRelation: string;
  receiverIdType: ReceiverIdType;
  receiverIdLast4: string;
  receiverPhone: string;
  witnessName: string;
  policeNocReference: string | null;
  note: string | null;
  releasedByName: string | null;
}

export interface MortuaryCertificate {
  immediateCause: string;
  immediateInterval: string | null;
  antecedentCause: string | null;
  antecedentInterval: string | null;
  underlyingCause: string | null;
  underlyingInterval: string | null;
  otherConditions: string | null;
  mannerOfDeath: MannerOfDeath;
  certifyingDoctorName: string;
  certifyingDoctorRegNo: string | null;
  certifiedAt: string;
}

export interface MortuaryCase {
  id: string;
  caseNumber: string;
  patient: { id: string; mrn: string; fullName: string } | null;
  unknownDescription: string | null;
  displayName: string;
  timeOfDeath: string;
  causeOfDeath: string | null;
  source: CaseSource;
  isMlc: boolean;
  policeStation: string | null;
  firNumber: string | null;
  emergencyCaseId: string | null;
  chamber: { id: string; code: string } | null;
  admittedAt: string;
  daysInStorage: number;
  status: CaseStatus;
  postMortemRequested: boolean;
  postMortemDone: boolean;
  release: MortuaryRelease | null;
  certificate: MortuaryCertificate | null;
  version: number;
}

export interface CasesQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: CaseStatus;
  sort?: string;
}
