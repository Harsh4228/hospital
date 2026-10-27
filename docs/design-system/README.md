# Hospital design system (copy)

This folder is a read-only copy of the Hospital design system, taken on 21 Oct 2026 so it is available offline and in code review.

- **Source of truth:** https://claude.ai/artifact/6mmfQuzqXHvreG2QAyEyFt. If the two differ, the source wins; refresh this copy.
- **Start with** [`project/README.md`](project/README.md): principles, colour, type, spacing, writing, icons.
- **Tokens:** [`project/tokens.json`](project/tokens.json). In code they live in `frontend/app/globals.css`.
- **Components:** each folder in [`project/components/`](project/components/) has a README with usage rules. Some have a `preview.html`. `bundle.css` is the reference styling; the web app re-creates it with Tailwind in `frontend/shared/components/`.
- **Research:** [`project/References.md`](project/References.md) lists the healthcare products studied and what was taken from each.

## Where the web app departs from this copy

Decided after the copy was taken; the source artifact has not been updated yet:

- **Name**: the product is now called Hospital (the source still says Hospita).
- **Sidebar groups**: Home, then Patients, Staff and access, Hospital setup, instead of Today / Clinical / Admin. Labels fit on one line.
- **Focus**: text fields show a 2px `primary` edge while typing; the yellow `focus` ring with the ink outline stays for keyboard focus on buttons, links, tabs and checkboxes.
- **Top bar**: frosted glass (`surface` at 75% with blur) instead of solid `surface`, so it is a floating element.
- **Icons**: Lucide (`lucide-react`), as the copy recommends.
- **Motion and loading**: content rises in, the theme change flows across the screen, and loading shows skeletons with the HealingLoader. All of it is off under reduced motion.

Not every component exists in the web app yet. PatientSite and TriageChip will be built with the modules that need them (the patient portal, emergency). The others, PatientBanner included, are in `frontend/shared/components/`.
