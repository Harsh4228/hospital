import { subscribe } from '../../../common/events.ts';
import type { Db } from '../../../database/client.ts';

// Moves this module's rows to the kept patient when two records are merged. Runs inside the
// merge transaction (patients.service merge), so a failure here undoes the whole merge.
export const emergencyMergeRepository = {
  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.emergencyCase.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.emergencyMlc.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};

export function registerEmergencyPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await emergencyMergeRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
