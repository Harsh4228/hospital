# Decisions

Short records of the big choices: what was decided, why, and what it costs. Add a new numbered file when a choice is hard to reverse or would surprise a new developer. Do not edit an accepted decision; write a new one that replaces it.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-modular-monolith-on-express.md) | A modular monolith on Express, not microservices or NestJS | Accepted |
| [0002](0002-no-shared-code-between-apps.md) | The web app and the API share no code; the contract is OpenAPI | Accepted |
| [0003](0003-auth-with-cookie-jwt-and-rotating-refresh.md) | JWT access tokens and rotating refresh tokens in httpOnly cookies | Accepted |
| [0004](0004-typescript-runs-natively-on-node.md) | The API runs TypeScript directly on Node 24, with no build step | Accepted |
| [0005](0005-own-components-from-the-design-system.md) | UI components built from the Hospital design system, not shadcn/ui | Accepted |
| [0006](0006-frontend-tooling-versions.md) | Frontend stays on TypeScript 5 and ESLint 9 until Next.js lint supports newer | Accepted |
| [0007](0007-sensitive-fields-and-patient-files.md) | ID numbers encrypted with a blind index; patient files behind a storage interface | Accepted |
| [0008](0008-aadhaar-numbers-are-not-stored.md) | Aadhaar: only the last 4 digits and a keyed hash are kept | Accepted |
| [0009](0009-restricted-database-login.md) | The API runs as a restricted database login; the audit log is append-only | Accepted |
| [0010](0010-hosting-in-india.md) | Hosting in an Indian cloud region (DPDP Act), one branch at go-live; the go-live checklist | Accepted |
| [0011](0011-audit-log-archiving.md) | Audit log: one append-only table now, monthly archiving to object storage later | Accepted |
| [0012](0012-scss-modules-for-animated-components.md) | SCSS modules for animated components (HealingLoader); Tailwind for everything else | Accepted |
| [0013](0013-motion-and-gsap-for-animation.md) | Framer Motion for UI motion, GSAP for timelines; everything off under reduced motion | Accepted |
| [0014](0014-multi-tenant-by-hospital.md) | One database for many hospitals: every row carries `hospital_id`, every query is scoped by it | Accepted |
| [0015](0015-frontend-tests-with-vitest.md) | Frontend tests with Vitest, Testing Library and jsdom, next to the code they test | Accepted |
| [0016](0016-patient-link-without-patient-accounts.md) | Patients see their bills and appointments through a shared, expiring link, not an account | Accepted |
| [0017](0017-in-process-domain-events.md) | In-process synchronous domain events executed inside the caller's transaction | Accepted |
| [0018](0018-pharmacy-sales-billed-through-billing.md) | Pharmacy sales are billed through billing, priced from the medicine master | Accepted |
| [0019](0019-one-gender-wards.md) | A ward can be kept for one gender; admission and transfer enforce it | Accepted |
| [0020](0020-merge-patients-without-delete.md) | Duplicate patient records are merged without deleting either | Accepted |
| [0021](0021-outside-services-behind-switches.md) | Outside services (ABDM, SMS, video, PACS, AI) are built behind switches that start off | Accepted |
| [0022](0022-radiology-module-and-pacs-link.md) | Radiology is its own module; PACS is a viewer link, no image storage | Accepted |
| [0023](0023-blood-bank-units-per-bag.md) | Blood bank tracks each bag; issue only after a compatible cross-match | Accepted |

Template:

```markdown
# NNNN. Title

Date: YYYY-MM-DD · Status: Accepted

## Context
## Decision
## Consequences
```
