// Public API of the crm module for other modules.
export { crmService } from './crm.service.ts';
export { registerCrmPatientsMerged } from './events/patients-merged.ts';
export { registerCrmFeedbackSource, type FeedbackSource, type PortalFeedbackRow } from './feedback-source.ts';
