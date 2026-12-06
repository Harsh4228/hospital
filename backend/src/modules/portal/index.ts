// Public API of the portal module (links staff share with patients, patient feedback for crm).
import { portalExtrasService } from './portal-extras.service.ts';
import { portalService as base } from './portal.service.ts';

export const portalService = {
  ...base,
  // For crm: (ctx: AuthedContext, query: ListFeedbackQuery) => Promise<Page<PortalFeedbackRow>>.
  listFeedback: portalExtrasService.listFeedback,
};
export type { ListFeedbackQuery } from './portal.schemas.ts';
