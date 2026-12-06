import type { AuthedContext } from '../../common/request-context.ts';

// Patient-portal feedback comes from the portal module. CRM does not import portal directly:
// app.ts registers the portal's list function here at startup (see wave7-snippets/crm.md), so this
// module builds and runs before the portal exports it.
export interface PortalFeedbackRow {
  id: string;
  patientId: string | null;
  rating: number | null;
  comment: string | null;
  submittedAt: Date | string;
}

export type FeedbackSource = (
  ctx: AuthedContext,
  query: { page: number; pageSize: number },
) => Promise<{ data: PortalFeedbackRow[]; meta: { page: number; pageSize: number; total: number } }>;

let source: FeedbackSource | null = null;

export function registerCrmFeedbackSource(fn: FeedbackSource) {
  source = fn;
}

export const feedbackSource = () => source;
