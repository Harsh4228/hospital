-- Aadhaar numbers are no longer stored, not even encrypted (docs/decisions/0008).
-- Keep the last 4 digits and the keyed hash; drop the encrypted full number.
UPDATE "patients_patient"
SET "id_proof_number_encrypted" = NULL
WHERE "id_proof_type" = 'AADHAAR' AND "id_proof_number_encrypted" IS NOT NULL;
