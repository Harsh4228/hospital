# 0007. Encrypted ID numbers and patient files behind a storage interface

Date: 2026-10-22 · Status: Accepted

## Context

Patient registration takes an ID proof (Aadhaar, PAN, passport ...). These numbers are sensitive and must be encrypted at rest. Staff still need to spot duplicate registrations, which means matching an ID number without decrypting every row.

Patients also bring old reports, scans and consent forms. Production will keep them in S3-compatible storage (AWS S3 or Cloudflare R2), but none is chosen yet, and development needs something that works offline.

## Decision

**ID numbers** (`src/common/field-encryption.ts`):

- Encrypted with AES-256-GCM, a fresh IV per value, stored as `v1.<iv>.<tag>.<ciphertext>`. The version prefix leaves room for key rotation.
- Only the last 4 characters are stored in clear, and only they are ever returned by the API or written to the audit log.
- A keyed HMAC of `TYPE:NUMBER` (a "blind index") is stored for exact-match duplicate checks.
- Both keys are derived (HKDF) from one secret, `FIELD_ENCRYPTION_KEY`.
- The full number is never shown in v1. If a role ever needs it, add a permission and an audited "reveal" endpoint.

**Files** (`src/common/file-storage.ts`):

- Modules store a storage key, never a path. A `FileStorage` interface has one driver today, a local folder (`STORAGE_LOCAL_DIR`, default `backend/uploads`, git-ignored).
- An S3/R2 driver can be added later without touching the patients module.
- Uploads are limited to PDF, JPEG and PNG. The type is checked from the file's first bytes, not its name. The size limit is `UPLOAD_MAX_MB`, default 10.
- Files are streamed back only through the API, with `Cache-Control: private, no-store`. Every open is audited.
- "Removing" a document hides it. The file and its record are kept.

## Consequences

- **The key matters.** Losing `FIELD_ENCRYPTION_KEY` makes stored ID numbers unreadable, and changing it needs a re-encryption script. It must be backed up separately from the database.
- **Search limits.** ID numbers can be searched only by exact match, not partially.
- **Backups.** The local `uploads/` folder must be backed up together with the database until cloud storage is in place.
- **Orphan files.** A file is written before its database row. A failed save can leave an unreferenced file behind, which is harmless; the reverse could leave a row pointing at nothing.
