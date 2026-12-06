import type { Db } from '../database/client.ts';
import type { AuthedContext } from './request-context.ts';

export interface OpdVisitCompletedEvent {
  name: 'OpdVisitCompleted';
  visitId: string;
  patientId: string;
  doctorId: string;
  branchId: string;
  hospitalId: string;
  // settings_service ids of the services ordered on the visit (lab tests and imaging).
  serviceIds: string[];
}

export interface LabResultVerifiedEvent {
  name: 'LabResultVerified';
  orderId: string;
  patientId: string;
  orderingDoctorId: string | null;
  branchId: string;
  hospitalId: string;
}

export interface LabCriticalResultEvent {
  name: 'LabCriticalResult';
  orderId: string;
  patientId: string;
  orderingDoctorId: string | null;
  parameterName: string;
  value: string;
  flag: 'LL' | 'HH';
  branchId: string;
  hospitalId: string;
}

export interface IpdPatientAdmittedEvent {
  name: 'IpdPatientAdmitted';
  admissionId: string;
  patientId: string;
  wardId: string;
  bedId: string;
  // The doctor the patient is admitted under; notifications alerts them (else everyone with ipd.read).
  admittingDoctorId?: string | null;
  branchId: string;
  hospitalId: string;
}

export interface PharmacyStockLowEvent {
  name: 'PharmacyStockLow';
  medicineId: string;
  medicineName: string;
  currentStock: number;
  reorderLevel: number;
  branchId: string;
  hospitalId: string;
}

export interface InventoryStockLowEvent {
  name: 'InventoryStockLow';
  itemId: string;
  itemName: string;
  currentStock: number;
  reorderLevel: number;
  branchId: string;
  hospitalId: string;
}

export interface BillingBillCancelledEvent {
  name: 'BillingBillCancelled';
  billId: string;
  source: 'MANUAL' | 'OPD' | 'IPD' | 'PHARMACY';
  patientId: string;
  branchId: string;
  hospitalId: string;
}

// A duplicate patient record was merged into another. Every module that stores patient_id moves
// its rows from mergedPatientId to keptPatientId, inside the merge transaction.
export interface PatientsMergedEvent {
  name: 'PatientsMerged';
  keptPatientId: string;
  mergedPatientId: string;
  branchId: string;
  hospitalId: string;
}

// A blood bag was issued to a patient on a blood request. Billing adds the charge for the
// component to the patient's bill (inside the issue transaction).
export interface BloodbankUnitIssuedEvent {
  name: 'BloodbankUnitIssued';
  requestId: string;
  requestNumber: string;
  unitId: string;
  bagNumber: string;
  component: 'WHOLE_BLOOD' | 'PRBC' | 'FFP' | 'PLATELETS' | 'CRYO';
  bloodGroup: 'A_POS' | 'A_NEG' | 'B_POS' | 'B_NEG' | 'AB_POS' | 'AB_NEG' | 'O_POS' | 'O_NEG';
  patientId: string;
  branchId: string;
  hospitalId: string;
}

// IPD released a bed (discharge, or the old bed on a transfer); the bed is now CLEANING.
// Housekeeping raises a discharge (terminal) clean request, inside the releasing transaction.
export interface BedsBedReleasedEvent {
  name: 'BedsBedReleased';
  bedId: string;
  admissionId: string;
  patientId: string | null;
  branchId: string;
  hospitalId: string;
}

// An ambulance trip for a registered patient was completed with a charge. Billing adds the charge
// (paise) to the patient's bill, inside the completion transaction. serviceId is the settings
// service (ambulance tariff) it was priced from, or null when the charge was typed in.
export interface AmbulanceTripCompletedEvent {
  name: 'AmbulanceTripCompleted';
  tripId: string;
  tripNumber: string;
  tripType: 'EMERGENCY_PICKUP' | 'INTER_FACILITY' | 'DISCHARGE_DROP';
  patientId: string;
  serviceId: string | null;
  chargeMinor: number;
  branchId: string;
  hospitalId: string;
}

// An insurance claim was settled (fully or in part) by the payer. Billing can record the payer's
// payment (settledMinor, with TDS) against the bill (inside the settlement transaction).
export interface InsuranceClaimSettledEvent {
  name: 'InsuranceClaimSettled';
  claimId: string;
  claimNumber: string;
  billId: string;
  patientId: string;
  // The TPA if the policy has one, else the insurer.
  payerName: string;
  claimedMinor: number;
  settledMinor: number;
  tdsMinor: number;
  disallowedMinor: number;
  // YYYY-MM-DD
  settledOn: string;
  settlementReference: string | null;
  branchId: string;
  hospitalId: string;
}

export type DomainEvent =
  | PatientsMergedEvent
  | OpdVisitCompletedEvent
  | LabResultVerifiedEvent
  | LabCriticalResultEvent
  | IpdPatientAdmittedEvent
  | PharmacyStockLowEvent
  | InventoryStockLowEvent
  | BillingBillCancelledEvent
  | BloodbankUnitIssuedEvent
  | CssdLoadRecalledEvent
  | BedsBedReleasedEvent
  | AmbulanceTripCompletedEvent
  | InsuranceClaimSettledEvent;

// A sterilisation load failed an indicator; every set of it went to "Needs reprocessing"
// (inside the recording transaction). issuedSets were out at a department at the time and may
// reach a patient: notifications can alert those departments.
export interface CssdLoadRecalledEvent {
  name: 'CssdLoadRecalled';
  cycleId: string;
  cycleNumber: string;
  setIds: string[];
  issuedSets: { setId: string; code: string; departmentId: string }[];
  branchId: string;
  hospitalId: string;
}

export type DomainEventName = DomainEvent['name'];

export type EventHandler<E extends DomainEvent> = (ctx: AuthedContext, event: E, tx: Db) => Promise<void>;

const handlers: { [K in DomainEventName]?: EventHandler<any>[] } = {};

export type ExtractEvent<N extends DomainEventName> = Extract<DomainEvent, { name: N }>;

export function subscribe<N extends DomainEventName>(eventName: N, handler: EventHandler<ExtractEvent<N>>): void {
  if (!handlers[eventName]) {
    handlers[eventName] = [];
  }
  handlers[eventName]!.push(handler as EventHandler<any>);
}

export async function publish<E extends DomainEvent>(ctx: AuthedContext, event: E, tx: Db): Promise<void> {
  const registered = handlers[event.name] as EventHandler<E>[] | undefined;
  if (!registered || registered.length === 0) return;
  for (const handler of registered) {
    await handler(ctx, event, tx);
  }
}

export function clearSubscriptions(): void {
  for (const key of Object.keys(handlers)) {
    delete handlers[key as DomainEventName];
  }
}
