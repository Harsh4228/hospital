import { subscribe } from '../../../common/events.ts';
import { mortuaryRepository } from '../mortuary.repository.ts';

// Moves mortuary records to the kept patient when two records are merged (inside the merge transaction).
export function registerMortuaryPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await mortuaryRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
