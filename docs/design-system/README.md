# Hospital design system (copy)

This folder is a read-only copy of the Hospital design system, taken on 21 Oct 2026 so it is available offline and in code review.

- **Source of truth:** https://claude.ai/artifact/6mmfQuzqXHvreG2QAyEyFt. If the two differ, the source wins; refresh this copy.
- **Start with** [`project/README.md`](project/README.md): principles, colour, type, spacing, writing, icons.
- **Tokens:** [`project/tokens.json`](project/tokens.json). In code they live in `frontend/app/globals.css`.
- **Components:** each folder in [`project/components/`](project/components/) has a README with usage rules. Some have a `preview.html`. `bundle.css` is the reference styling; the web app re-creates it with Tailwind in `frontend/shared/components/`.
- **Research:** [`project/References.md`](project/References.md) lists the healthcare products studied and what was taken from each.

Not every component exists in the web app yet. PatientBanner, PatientSite and TriageChip will be built with the modules that need them (patients, the patient portal, emergency).
