# 0010. Hosting in an Indian cloud region, one branch at go-live

Date: 2026-10-23 · Status: Accepted

## Context

Hospital holds health records of patients in India. The Digital Personal Data Protection Act, 2023 (DPDP Act) and its rules govern this data: consent, purpose limits, security safeguards, breach notice, and possible limits on transfers abroad. Health data is also what patients and regulators care most about. The first hospital has one branch, though every table already carries `branch_id`.

## Decision

- **Region.** Production runs in an Indian region of a major cloud, for example AWS Mumbai (`ap-south-1`), with backups in a second Indian region (for example AWS Hyderabad, `ap-south-2`). Patient data, backups, logs and uploaded files stay in India.
- **Shape.** The API and web app run as the Docker images in this repository behind HTTPS (a managed load balancer with TLS), with managed PostgreSQL (for example RDS for PostgreSQL) encrypted at rest. Uploaded files move from local disk to object storage in the same region (S3) before go-live.
- **One branch at go-live.** The app runs with one branch. Multi-branch screens and rules come later; the data model already supports them (`branch_id`, `hospital_id`).
- **Secrets** (JWT secret, field encryption key, database passwords) live in the cloud's secret store, not in files on servers. The field encryption key moves to a KMS-backed key before go-live.

## Go-live checklist

These are known gaps, tracked here so none is forgotten:

- HTTPS everywhere, `COOKIE_SECURE=true`, HSTS; a Content Security Policy on the web app.
- API docs (`/api/docs`) off or behind login in production.
- Two-factor login for Admins; "forgot password" by email or SMS.
- Daily database backups with point-in-time recovery, and a restore tested before go-live.
- Monthly audit archiving ([decision 0011](0011-audit-log-archiving.md)).
- Object storage for documents, with virus scanning of uploads.
- Monitoring and alerts: health check, error rate, database load, disk, failed logins.
- Login rate limits shared across API instances (Redis) once more than one instance runs.
- A DPDP review: privacy notice and consent text, data retention periods, breach-response steps, and a named contact for data requests.
- The Aadhaar legal opinion ([decision 0008](0008-aadhaar-numbers-are-not-stored.md)).
- The clinical team reviews the vitals ranges (`patients/vitals-flags.ts`).

## Consequences

- Hosting outside India, or a global CDN that caches API responses, is ruled out for patient data.
- An Indian region can cost a little more and has fewer managed services than the largest regions; nothing Hospital uses is missing.
- Adding a branch later is a product change (screens, permissions per branch), not a data migration.
