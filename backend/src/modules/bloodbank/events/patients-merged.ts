import { subscribe } from '../../../common/events.ts';
import { bloodbankRepository } from '../bloodbank.repository.ts';

// Moves blood requests, cross-matches, reactions and issued bags to the kept patient when two
// records are merged (inside the merge transaction).
export function registerBloodbankPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await bloodbankRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
