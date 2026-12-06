import type { Tone } from '@/shared/components/status-pill';

export type BedType = 'GENERAL' | 'SEMI_PRIVATE' | 'PRIVATE' | 'ICU';
export const BED_TYPES: readonly BedType[] = ['GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'ICU'];
export type BedStatus = 'FREE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING';

export interface BedOccupantSummary {
  admissionId: string;
  patientId: string;
  patientName: string;
  uhid: string;
  gender?: string;
  age?: string;
  admittedAt: string;
}

export interface BedSummary {
  id: string;
  code: string;
  bedType: BedType;
  status: BedStatus;
  notes?: string | null;
  wardId: string;
  wardName: string;
  // Set when the ward takes one gender only.
  wardGender?: WardGender | null;
  roomId: string;
  roomName: string;
  isActive: boolean;
  occupant?: BedOccupantSummary;
}

export type WardGender = "MALE" | "FEMALE";

export interface BedAssignmentDetail {
  id: string;
  bedId: string;
  admissionId: string;
  patientId: string;
  patientName?: string;
  uhid?: string;
  from: string;
  to?: string | null;
  notes?: string | null;
}

export interface BedDetail {
  id: string;
  code: string;
  bedType: BedType;
  status: BedStatus;
  notes?: string | null;
  wardId: string;
  wardName: string;
  roomId: string;
  roomName: string;
  isActive: boolean;
  version: number;
  activeAssignment?: BedAssignmentDetail;
}

export interface RoomSummary {
  id: string;
  wardId: string;
  name: string;
  code: string;
  roomType?: string | null;
  isActive: boolean;
  bedCount: number;
}

export interface WardSummary {
  id: string;
  name: string;
  code: string;
  floor?: string | null;
  description?: string | null;
  gender?: WardGender | null;
  isActive: boolean;
  roomCount: number;
  bedCount: number;
  rooms: RoomSummary[];
}

export interface BedTariffSummary {
  id: string;
  bedType: BedType;
  dailyRateMinor: number;
  taxPercent: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
}

export interface ListBedsQuery {
  wardId?: string;
  bedType?: BedType;
  status?: BedStatus;
  search?: string;
}

export interface UpdateBedStatusInput {
  status: 'FREE' | 'RESERVED' | 'CLEANING';
  notes?: string | null;
}

export interface CreateWardInput {
  name: string;
  code: string;
  floor?: string | null;
  description?: string | null;
  gender?: WardGender | null;
}

export interface UpdateWardInput {
  name?: string;
  floor?: string | null;
  description?: string | null;
  gender?: WardGender | null;
  isActive?: boolean;
}

export interface CreateRoomInput {
  wardId: string;
  name: string;
  code: string;
  roomType?: string | null;
}

export interface CreateBedInput {
  roomId: string;
  code: string;
  bedType: BedType;
  notes?: string | null;
}

export interface UpdateBedInput {
  code?: string;
  bedType?: BedType;
  notes?: string | null;
  isActive?: boolean;
}

export interface CreateBedTariffInput {
  bedType: BedType;
  dailyRateMinor: number;
  taxPercent: number;
  effectiveFrom: string;
}

export const BED_STATUS_INFO: Record<BedStatus, { label: string; tone: Tone }> = {
  FREE: { label: 'Free', tone: 'success' },
  OCCUPIED: { label: 'Occupied', tone: 'primary' },
  RESERVED: { label: 'Reserved', tone: 'info' },
  CLEANING: { label: 'Cleaning', tone: 'warning' },
};

export const BED_TYPE_LABELS: Record<BedType, string> = {
  GENERAL: 'General Ward',
  SEMI_PRIVATE: 'Semi-Private Room',
  PRIVATE: 'Private Room',
  ICU: 'Intensive Care Unit (ICU)',
};


// Whether a bed's ward takes this patient: a one-gender ward refuses the other gender. A patient
// whose gender is other or not known yet can go anywhere (the API applies the same rule).
export function bedSuits(bed: Pick<BedSummary, "wardGender">, patientGender: string | null | undefined) {
  if (!bed.wardGender || (patientGender !== "MALE" && patientGender !== "FEMALE")) return true;
  return bed.wardGender === patientGender;
}
