import { registerAmbulancePatientsMerged } from '../modules/ambulance/index.ts';
import { registerAppointmentsPatientsMerged } from '../modules/appointments/events/patients-merged.ts';
import { registerBedsPatientsMerged } from '../modules/beds/events/patients-merged.ts';
import { registerBillingPatientsMerged } from '../modules/billing/events/patients-merged.ts';
import { registerBloodbankPatientsMerged } from '../modules/bloodbank/index.ts';
import { registerCrmPatientsMerged } from '../modules/crm/index.ts';
import { registerDietPatientsMerged } from '../modules/diet/index.ts';
import { registerEmergencyPatientsMerged } from '../modules/emergency/events/patients-merged.ts';
import { registerEmrPatientsMerged } from '../modules/emr/index.ts';
import { registerFrontdeskPatientsMerged } from '../modules/frontdesk/index.ts';
import { registerIcuPatientsMerged } from '../modules/icu/index.ts';
import { registerInsurancePatientsMerged } from '../modules/insurance/index.ts';
import { registerIpdPatientsMerged } from '../modules/ipd/events/patients-merged.ts';
import { registerLabPatientsMerged } from '../modules/lab/events/patients-merged.ts';
import { registerMortuaryPatientsMerged } from '../modules/mortuary/index.ts';
import { registerNotificationsPatientsMerged } from '../modules/notifications/events/patients-merged.ts';
import { registerNursingPatientsMerged } from '../modules/nursing/index.ts';
import { registerOpdPatientsMerged } from '../modules/opd/events/patients-merged.ts';
import { registerOtPatientsMerged } from '../modules/ot/index.ts';
import { registerPharmacyPatientsMerged } from '../modules/pharmacy/events/patients-merged.ts';
import { registerPortalPatientsMerged } from '../modules/portal/events/patients-merged.ts';
import { registerQualityPatientsMerged } from '../modules/quality/index.ts';
import { registerRadiologyPatientsMerged } from '../modules/radiology/index.ts';
import { registerSpecialtyPatientsMerged } from '../modules/specialty/index.ts';

// Each module moves its own rows when two patient records are merged. Add a new module here.
const handlers: Array<() => void> = [
  registerAppointmentsPatientsMerged,
  registerBedsPatientsMerged,
  registerBillingPatientsMerged,
  registerEmergencyPatientsMerged,
  registerIpdPatientsMerged,
  registerLabPatientsMerged,
  registerNotificationsPatientsMerged,
  registerOpdPatientsMerged,
  registerPharmacyPatientsMerged,
  registerPortalPatientsMerged,
  registerFrontdeskPatientsMerged,
  registerIcuPatientsMerged,
  registerOtPatientsMerged,
  registerNursingPatientsMerged,
  registerRadiologyPatientsMerged,
  registerBloodbankPatientsMerged,
  registerEmrPatientsMerged,
  registerSpecialtyPatientsMerged,
  registerInsurancePatientsMerged,
  registerDietPatientsMerged,
  registerAmbulancePatientsMerged,
  registerMortuaryPatientsMerged,
  registerCrmPatientsMerged,
  registerQualityPatientsMerged,
];

export function registerPatientsMergedHandlers(): void {
  for (const register of handlers) register();
}
