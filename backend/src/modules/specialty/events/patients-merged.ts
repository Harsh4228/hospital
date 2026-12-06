import { subscribe } from '../../../common/events.ts';
import { specialtyRepository } from '../specialty.repository.ts';

// Moves pregnancies, ANC visits, dialysis sessions and physiotherapy plans and sessions to the kept
// patient when two records are merged (inside the merge transaction).
export function registerSpecialtyPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await specialtyRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
