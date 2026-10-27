# 0008. Aadhaar numbers are not stored

Date: 2026-10-23 · Status: Accepted. Amends [0007](0007-sensitive-fields-and-patient-files.md) for Aadhaar only.

## Context

Decision 0007 stores every ID proof number encrypted. UIDAI rules restrict which organisations may store Aadhaar numbers, and those that do must keep them in a dedicated Aadhaar Data Vault. Aadhaar also cannot be made mandatory for receiving care. A legal opinion is being sought separately.

## Decision

- For Aadhaar, Hospital keeps only:
  - the last 4 digits (`id_proof_last4`), for display
  - a keyed hash of the full number (`id_proof_hash`), for duplicate checks
- The full number is never stored, not even encrypted. `id_proof_number_encrypted` stays empty for Aadhaar, and a migration (`20261022190000_aadhaar_not_stored`) cleared any existing values.
- Numbers are checked before they are dropped: 12 digits not starting with 0 or 1, and a correct Verhoeff check digit, which catches almost every typo. The check runs in the API and, for instant feedback, in the web form.
- Aadhaar stays optional at registration. Prefer ABHA, which is designed for health records.
- Other ID types (PAN, Voter ID, passport, driving licence, ABHA) are still stored encrypted under decision 0007.

## Consequences

- An Aadhaar number cannot be shown, printed or sent anywhere later, for example to ABDM. Staff must ask the patient again if it is ever needed.
- Duplicate checks still work, because the hash of the same number always matches.
- If the legal opinion allows storage in a compliant vault, a new decision would add one. Numbers dropped before then cannot be recovered.
