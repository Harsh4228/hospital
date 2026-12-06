import { subscribe } from '../../../common/events.ts';
import type { Db } from '../../../database/client.ts';

// Moves this module's rows to the kept patient when two records are merged. Runs inside the
// merge transaction (patients.service merge), so a failure here undoes the whole merge.
export const pharmacyMergeRepository = {
  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.pharmacySale.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.pharmacyReturn.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.pharmacyIndent.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};

export function registerPharmacyPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await pharmacyMergeRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
