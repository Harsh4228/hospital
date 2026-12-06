import { subscribe } from '../../../common/events.ts';
import { qualityRepository } from '../quality.repository.ts';

// Moves incidents to the kept patient when two records are merged (inside the merge transaction).
export function registerQualityPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await qualityRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
