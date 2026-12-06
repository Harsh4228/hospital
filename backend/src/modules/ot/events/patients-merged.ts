import { subscribe } from '../../../common/events.ts';
import { otRepository } from '../ot.repository.ts';

// Moves surgeries to the kept patient when two records are merged (inside the merge transaction).
export function registerOtPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await otRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
