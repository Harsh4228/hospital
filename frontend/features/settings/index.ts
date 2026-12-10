// Public API of the settings feature. Other code imports only from here.
export { HospitalProfilePage } from "./components/hospital-profile-form";
export { DepartmentsPage } from "./components/departments-page";
export { ServicesPage } from "./components/services-page";
export { TaxesPage } from "./components/taxes-page";
export { IdFormatsPage } from "./components/id-formats-page";
export { DepartmentCountStat } from "./components/department-count-stat";
export { PublicHomePage } from "./components/public-home-page";
export { PublicSiteLayout, type SiteLink } from "./components/public-site-layout";
export { useActiveDepartments, usePublicHospital, useTaxes, useHospital, useServices } from "./hooks/use-settings";
export { AllServices } from "./components/all-services";
export type { Department, Hospital, Service, ServiceCategory, Tax } from "./types";
