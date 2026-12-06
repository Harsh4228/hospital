import { subscribe } from '../../../common/events.ts';
import { frontdeskRepository } from '../frontdesk.repository.ts';

// Moves visitor passes to the kept patient when two records are merged (inside the merge transaction).
export function registerFrontdeskPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await frontdeskRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
