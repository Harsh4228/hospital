import { subscribe } from '../../../common/events.ts';
import { dietRepository } from '../diet.repository.ts';

// Moves diet orders and served meals to the kept patient when two records are merged (inside the
// merge transaction).
export function registerDietPatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await dietRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
