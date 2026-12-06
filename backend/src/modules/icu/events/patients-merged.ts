import { subscribe } from '../../../common/events.ts';
import { icuRepository } from '../icu.repository.ts';

// Moves ICU chart entries to the kept patient when two records are merged (inside the merge transaction).
export function registerIcuPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await icuRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
