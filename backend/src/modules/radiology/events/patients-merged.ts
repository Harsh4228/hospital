import { subscribe } from '../../../common/events.ts';
import { radiologyRepository } from '../radiology.repository.ts';

// Moves imaging orders to the kept patient when two records are merged (inside the merge transaction).
export function registerRadiologyPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await radiologyRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
