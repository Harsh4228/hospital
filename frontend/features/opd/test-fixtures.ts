import type { OpdVisit, OpdVisitSummary } from "./types";

export const FIXTURE_OPD_SUMMARY: OpdVisitSummary = {
  id: "visit-1",
  visitNumber: "OPD-2026-0001",
  status: "IN_PROGRESS",
  patient: {
    id: "pat-1",
    mrn: "MRN-0001",
    fullName: "Aarav Sharma",
  },
  doctor: {
    id: "doc-1",
    name: "Dr. Ananya Roy",
  },
  visitType: "NEW",
  orderCount: 1,
  startedAt: "2026-11-08T09:30:00Z",
  completedAt: null,
  billId: null,
  version: 1,
};

export const FIXTURE_OPD_COMPLETED_SUMMARY: OpdVisitSummary = {
  id: "visit-2",
  visitNumber: "OPD-2026-0002",
  status: "COMPLETED",
  patient: {
    id: "pat-2",
    mrn: "MRN-0002",
    fullName: "Priya Patel",
  },
  doctor: {
    id: "doc-1",
    name: "Dr. Ananya Roy",
  },
  visitType: "FOLLOW_UP",
  orderCount: 2,
  startedAt: "2026-11-08T10:00:00Z",
  completedAt: "2026-11-08T10:25:00Z",
  billId: null,
  version: 2,
};

export const FIXTURE_OPD_VISIT: OpdVisit = {
  ...FIXTURE_OPD_SUMMARY,
  appointmentId: "appt-1",
  patientDetails: {
    gender: "MALE",
    dateOfBirth: "1990-05-15",
  },
  doctorDetails: {
    qualifications: "MBBS, MD (Medicine)",
    specialty: "General Medicine",
    registrationNumber: "MCI-48291",
  },
  complaints: "Persistent cough and fever for 4 days",
  examination: "Bilateral rhonchi heard on auscultation, throat congested",
  diagnosis: "Acute Bronchitis",
  advice: "Adequate hydration, steam inhalation, rest",
  followUpDate: "2026-11-15",
  admissionAdvised: false,
  admissionReason: null,
  medicines: [
    {
      id: "med-1",
      medicine: "Amoxicillin + Clavulanic Acid",
      dose: "625 mg",
      frequency: "1-0-1",
      duration: "5 days",
      instructions: "After food",
    },
    {
      id: "med-2",
      medicine: "Paracetamol",
      dose: "650 mg",
      frequency: "SOS",
      duration: "3 days",
      instructions: "For temperature above 100 F",
    },
  ],
  orders: [
    {
      id: "ord-1",
      serviceId: "svc-cbc",
      code: "CBC",
      name: "Complete Blood Count",
      category: "LAB_TEST",
      note: "Urgent",
    },
    {
      id: "ord-2",
      serviceId: "svc-cxr",
      code: "CXR",
      name: "Chest X-Ray PA View",
      category: "IMAGING",
      note: null,
    },
  ],
  completedBy: null,
};

export const FIXTURE_COMPLETED_VISIT: OpdVisit = {
  ...FIXTURE_OPD_VISIT,
  id: "visit-2",
  visitNumber: "OPD-2026-0002",
  status: "COMPLETED",
  completedAt: "2026-11-08T10:25:00Z",
  completedBy: {
    id: "doc-1",
    name: "Dr. Ananya Roy",
  },
  version: 2,
};

