import { subscribe } from '../../../common/events.ts';
import type { Db } from '../../../database/client.ts';

// Moves this module's rows to the kept patient when two records are merged. Runs inside the
// merge transaction (patients.service merge), so a failure here undoes the whole merge.
export const portalMergeRepository = {
  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.portalLink.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.portalFeedback.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.portalFeedback.updateMany({ where: { accountPatientId: fromId }, data: { accountPatientId: toId } });
  },
};

export function registerPortalPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await portalMergeRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
