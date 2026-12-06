import { subscribe } from '../../../common/events.ts';
import type { Db } from '../../../database/client.ts';

// Moves this module's rows to the kept patient when two records are merged. Runs inside the
// merge transaction (patients.service merge), so a failure here undoes the whole merge.
export const billingMergeRepository = {
  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.billingBill.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.billingPayment.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};

export function registerBillingPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await billingMergeRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
