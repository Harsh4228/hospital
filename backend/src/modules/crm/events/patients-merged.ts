import { subscribe } from '../../../common/events.ts';
import { crmRepository } from '../crm.repository.ts';

// Moves converted enquiries and complaints to the kept patient when two records are merged
// (inside the merge transaction).
export function registerCrmPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await crmRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
