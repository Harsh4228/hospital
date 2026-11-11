import type { BedDetail, BedSummary, BedTariffSummary, WardSummary } from './types';

export const mockBedSummaryFree: BedSummary = {
  id: 'bed-1',
  code: 'B-101',
  bedType: 'GENERAL',
  status: 'FREE',
  wardId: 'ward-1',
  wardName: 'Male Medical Ward',
  roomId: 'room-1',
  roomName: 'Room 101',
  isActive: true,
};

export const mockBedSummaryOccupied: BedSummary = {
  id: 'bed-2',
  code: 'B-102',
  bedType: 'GENERAL',
  status: 'OCCUPIED',
  wardId: 'ward-1',
  wardName: 'Male Medical Ward',
  roomId: 'room-1',
  roomName: 'Room 101',
  isActive: true,
  occupant: {
    admissionId: 'adm-1',
    patientId: 'patient-1',
    patientName: 'Ramesh Sharma',
    uhid: 'UHID-2026-0042',
    admittedAt: '2026-11-05T08:30:00.000Z',
  },
};

export const mockBedSummaryCleaning: BedSummary = {
  id: 'bed-3',
  code: 'ICU-01',
  bedType: 'ICU',
  status: 'CLEANING',
  notes: 'Disinfected after patient discharge',
  wardId: 'ward-2',
  wardName: 'Intensive Care Unit',
  roomId: 'room-2',
  roomName: 'ICU Main',
  isActive: true,
};

export const mockBedDetail: BedDetail = {
  id: 'bed-2',
  code: 'B-102',
  bedType: 'GENERAL',
  status: 'OCCUPIED',
  wardId: 'ward-1',
  wardName: 'Male Medical Ward',
  roomId: 'room-1',
  roomName: 'Room 101',
  isActive: true,
  version: 1,
  activeAssignment: {
    id: 'asgn-1',
    bedId: 'bed-2',
    admissionId: 'adm-1',
    patientId: 'patient-1',
    patientName: 'Ramesh Sharma',
    uhid: 'UHID-2026-0042',
    from: '2026-11-05T08:30:00.000Z',
  },
};

export const mockWardSummary: WardSummary = {
  id: 'ward-1',
  name: 'Male Medical Ward',
  code: 'MMW',
  floor: '1st Floor',
  description: 'Inpatient medicine and post-op recovery',
  isActive: true,
  roomCount: 1,
  bedCount: 2,
  rooms: [
    {
      id: 'room-1',
      wardId: 'ward-1',
      name: 'Room 101',
      code: 'R-101',
      isActive: true,
      bedCount: 2,
    },
  ],
};

export const mockTariffSummary: BedTariffSummary = {
  id: 'tariff-1',
  bedType: 'GENERAL',
  dailyRateMinor: 150000, // ₹1,500.00
  taxPercent: 5,
  effectiveFrom: '2026-01-01',
  effectiveTo: null,
};

