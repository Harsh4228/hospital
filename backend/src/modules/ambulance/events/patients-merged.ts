import { subscribe } from '../../../common/events.ts';
import { ambulanceRepository } from '../ambulance.repository.ts';

// Moves ambulance trips to the kept patient when two records are merged (inside the merge transaction).
export function registerAmbulancePatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await ambulanceRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
