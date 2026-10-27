# Hospital

Hospital is the design system for the Hospital hospital management system: the staff app (OPD, IPD, wards, pharmacy, lab, billing, store, reports) and the patient-facing website and portal. It is built for people who are busy, interrupted and sometimes tired, so every rule favours clarity over decoration.

## Principles

1. **Clarity is safety.** Patient name, MRN, allergies and critical values must be impossible to miss and impossible to misread. Never rely on color alone: every status also has a word, a dot or a flag.
2. **Calm by default, loud only for danger.** The UI is mostly `ink` on `surface` and `ground` with one teal (`primary`). Red (`critical`) is kept for things that can hurt a patient or lose money.
3. **Dense but breathable for staff, spacious for patients.** Staff screens run on a 4px grid with 15px body text and compact tables. The patient site uses larger type, `space-12` sections and a serif display face.
4. **Borders, not shadows.** Cards sit on `ground` with a 1px `border`. Shadow (`shadow-overlay`) is only for things that float: dialogs, menus, toasts.
5. **Built for night shifts.** Every token has a dark value. Dark mode is a per-user setting for ward and emergency staff working at night.

## Color

- Page background is `ground` (a cool off-white), cards and tables are `surface` (white). We follow the NHS reasoning that dark text on a light but not white background reduces glare.
- `primary` (teal #0b6670) is the only brand hue. Use it for the primary button, links, the active nav item and selected rows (`primary-soft`). We chose teal over the usual hospital blue so `info` blue stays free to mean "scheduled / information".
- Semantic pairs always go together: `critical` on `critical-soft`, `warning` on `warning-soft`, `success` on `success-soft`, `info` on `info-soft`. All pairs pass 4.5:1 in both themes.
- `triage-red`, `triage-orange`, `triage-yellow`, `triage-green`, `triage-blue` are only for Manchester Triage categories in the emergency module.
- `focus` (yellow) is only for keyboard focus, always with an ink outline.

## Typography

- **IBM Plex Sans** (`--font-sans`) for all UI. It is neutral, has clear digits and a distinct 1/l/I, and comes with a matching mono.
- **IBM Plex Mono** (`--font-mono`) for MRNs, bill numbers, bed codes, times, vitals and lab values, so digits line up.
- **Source Serif 4** (`--font-serif`) for patient site headlines only. Never inside the staff app.
- Staff body text is 15px; patient site body text is 17 to 19px. Left-align everything. No italics; bold sparingly.
- All three load from Google Fonts. Next.js: use `next/font/google` with these families.

## Spacing, radius, layout

- 4px base: `space-1` 4, `space-2` 8, `space-3` 12, `space-4` 16, `space-6` 24, `space-8` 32, `space-12` 48, `space-16` 64.
- `radius-sm` (4px) for controls and badges, `radius-md` (8px) for cards and the patient banner, `radius-pill` for status pills and avatars only. Page sections and bands stay square.
- Staff app: top bar 52px, sidebar 208px, content padding `space-6`. See StaffShell.
- Patient site: max width 1280px, prose 65 characters. See PatientSite.
- Breakpoints: 640 (phone), 1024 (tablet, ward rounds), 1280 (desktop).

## Writing

- Plain words staff and patients use: "Call in", "Discharge", "Pay bill", not "Process encounter".
- Buttons are a verb plus an object. Errors say what to do next.
- Dates as `21 Oct 2026`, times in 24h `09:41` in the staff app, 12h `9:41 am` on the patient site.
- Example data in previews uses Indian names and ₹ as placeholders until the hospital's country is confirmed.

## Iconography

No icon set is chosen yet. Recommended: **Lucide** (`lucide-react`), 20px in the staff app at 1.75px stroke, always next to a text label in navigation. No emoji anywhere in the product.

## For developers

- Tokens become CSS custom properties (`--primary`, `--space-4`, `--radius-md`) in a single `tokens.css` that both the staff app and patient site import. Themes switch with `data-theme="dark"` on `<html>`.
- Components are built per feature in the Next.js app; this system defines how they look and behave, not shared code with the Express backend.
