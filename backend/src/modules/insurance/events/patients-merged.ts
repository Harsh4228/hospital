import { subscribe } from '../../../common/events.ts';
import { insuranceRepository } from '../insurance.repository.ts';

// Moves policies, pre-authorisations, claims and their documents to the kept patient when two
// records are merged (inside the merge transaction).
export function registerInsurancePatientsMerged() {
  subscribe('PatientsMerged', async (_ctx, event, tx) => {
    await insuranceRepository.repointPatient(event.mergedPatientId, event.keptPatientId, tx);
  });
}
