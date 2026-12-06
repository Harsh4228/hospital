import { subscribe } from '../../../common/events.ts';
import { emrRepository } from '../emr.repository.ts';

// Moves the problem list to the kept patient when two records are merged (inside the merge
// transaction).
export function registerEmrPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await emrRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
