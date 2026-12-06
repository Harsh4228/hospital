// The WHO surgical safety checklist, in its three pauses. Keys are stored; labels are shown.
export const CHECKLIST = {
  SIGN_IN: {
    label: 'Sign in (before anaesthesia)',
    items: {
      identity_confirmed: 'Patient has confirmed identity, site, procedure and consent',
      site_marked: 'Site marked, or not applicable',
      anaesthesia_check: 'Anaesthesia machine and medication check complete',
      oximeter_on: 'Pulse oximeter on the patient and working',
      allergy_known: 'Known allergy checked',
      airway_risk: 'Difficult airway or aspiration risk assessed',
      blood_loss_risk: 'Risk of more than 500 ml blood loss assessed, IV access and fluids planned',
    },
  },
  TIME_OUT: {
    label: 'Time out (before skin incision)',
    items: {
      team_introduced: 'All team members introduced by name and role',
      patient_confirmed: 'Patient name, procedure and incision site confirmed',
      antibiotic_given: 'Antibiotic prophylaxis given in the last 60 minutes, or not applicable',
      critical_events_reviewed: 'Anticipated critical events reviewed by surgeon, anaesthetist and nurse',
      sterility_confirmed: 'Sterility, including indicator results, confirmed',
      imaging_displayed: 'Essential imaging displayed, or not applicable',
    },
  },
  SIGN_OUT: {
    label: 'Sign out (before the patient leaves theatre)',
    items: {
      procedure_recorded: 'Name of the procedure recorded',
      counts_correct: 'Instrument, sponge and needle counts correct',
      specimen_labelled: 'Specimen labelled, including patient name, or not applicable',
      equipment_problems: 'Equipment problems to be addressed noted',
      recovery_concerns: 'Key concerns for recovery and management reviewed',
    },
  },
} as const;

export type ChecklistPhase = keyof typeof CHECKLIST;
export const CHECKLIST_PHASES = Object.keys(CHECKLIST) as ChecklistPhase[];
export const ALL_ITEM_KEYS = CHECKLIST_PHASES.flatMap((p) => Object.keys(CHECKLIST[p].items));

export type ChecklistState = Record<string, { done: boolean; by: string; byName: string; at: string }>;

export function phaseComplete(state: ChecklistState, phase: ChecklistPhase) {
  return Object.keys(CHECKLIST[phase].items).every((k) => state[k]?.done === true);
}

export function phaseOf(itemKey: string): ChecklistPhase | null {
  return CHECKLIST_PHASES.find((p) => itemKey in CHECKLIST[p].items) ?? null;
}
