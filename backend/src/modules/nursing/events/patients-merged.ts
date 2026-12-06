import { subscribe } from '../../../common/events.ts';
import { nursingRepository } from '../nursing.repository.ts';

// Moves handovers and intake/output entries to the kept patient when two records are merged
// (inside the merge transaction).
export function registerNursingPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await nursingRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
