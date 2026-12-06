# 0020. Duplicate patient records are merged without deleting either

Date: 2026-12-06 · Status: Accepted

## Context

Front desks register the same person twice (a new phone number, a spelling of the name, an emergency arrival registered as "unknown"). The second MRN splits the history: bills on one record, lab results on the other. Patient records are never deleted (CLAUDE.md), so "delete the duplicate" is not an option, and the MRN printed on old bills, wristbands and reports must still lead somewhere.

## Decision

- An admin with `patients.merge` picks the record to keep and the duplicate, with a reason. The duplicate gets `merged_into_id`, `merged_at`, `merge_reason` and a soft-delete stamp, so it drops out of search and lists; its row is never removed.
- Every module that holds a patient id moves its rows to the kept record inside the same transaction, through the `PatientsMerged` domain event (decision 0017). Each module registers its own handler (`events/patients-merged.ts`, wired in `app.ts`); the patients module does not touch other modules' tables.
- Opening the duplicate's id answers `404 PATIENT_MERGED` with the kept record's id and MRN, so the web app sends staff to the right record.
- The patient's own rows (history, vitals, documents, consents) move to the kept record; an allergy already on the kept record is not doubled. Contact fields stay as on the record chosen to keep. The merge is audited on both records.

## Consequences

- A new module that stores `patient_id` must add a merge handler, or its rows stay on the merged-away record. The modules list in `docs/architecture.md` marks this.
- A merge cannot be undone from the screen. Putting records apart again is a database task, guided by the audit log.
