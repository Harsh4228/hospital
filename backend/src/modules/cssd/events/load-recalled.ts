import { publish } from '../../../common/events.ts';
import type { AuthedContext } from '../../../common/request-context.ts';
import type { Db } from '../../../database/client.ts';

export interface LoadRecalledPayload {
  cycleId: string;
  cycleNumber: string;
  setIds: string[];
  // Sets that were out at a department when the load failed: they may reach a patient.
  issuedSets: { setId: string; code: string; departmentId: string }[];
}

// A sterilisation load failed an indicator and its sets were recalled (inside the recording
// transaction). Notifications can alert the departments holding recalled sets. The event type
// `CssdLoadRecalled` is added to common/events.ts from backend/wave4-snippets/cssd.md.
export async function publishLoadRecalled(ctx: AuthedContext, payload: LoadRecalledPayload, tx: Db) {
  await publish(ctx, { name: 'CssdLoadRecalled', ...payload, branchId: ctx.user.branchId, hospitalId: ctx.user.hospitalId }, tx);
}
