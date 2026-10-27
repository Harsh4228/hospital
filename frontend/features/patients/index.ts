// Public API of the patients feature. Other code imports only from here.
export { PatientsPage } from "./components/patients-page";
export { RegisterPatientPage } from "./components/register-patient-page";
export { PatientProfilePage } from "./components/patient-profile-page";
export { PatientCardPage } from "./components/patient-card-page";
export { PatientCountStat, RecentPatientsCard } from "./components/patient-home-cards";
export { usePatient } from "./hooks/use-patients";
export type { Patient, PatientSummary } from "./types";
