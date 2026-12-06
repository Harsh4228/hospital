// Public API of the radiology module for other modules.
export { radiologyService } from './radiology.service.ts';
export { registerRadiologyOpdVisitCompleted } from './events/opd-visit-completed.ts';
export { registerRadiologyPatientsMerged } from './events/patients-merged.ts';
