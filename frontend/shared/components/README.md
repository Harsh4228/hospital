# Shared components

Building blocks used by more than one feature. Each file holds one component (or a small family) and starts with a comment saying what it is and how to use it. They follow the Hospital design system (`docs/design-system/`): design tokens only, borders not shadows, every status has a word.

Feature-specific components live in `features/<module>/components/` instead, and are used through that feature's `index.ts`.

## Quick usage

```tsx
import { Button, buttonClass } from "@/shared/components/button";
<Button onClick={save}>Add department</Button>                        // primary (one per view)
<Button variant="secondary">Cancel</Button>                            // also "ghost", "danger"; size="sm" in tables
<Link href="/patients/new" className={buttonClass("primary")}>Register patient</Link>

import { Field, Input, Select, Checkbox } from "@/shared/components/field";
<Field label="Name" htmlFor="dept-name" required error={errors.name?.message} hint="As staff say it">
  <Input id="dept-name" invalid={!!errors.name} {...register("name")} />
</Field>

<Select id="pay-mode" invalid={!!errors.mode} {...register("mode")}>...</Select>  // short fixed lists; className sizes it

import { Combobox } from "@/shared/components/combobox";
<Controller control={control} name="doctorId" render={({ field }) => (   // long lists: type to filter
  <Combobox id="appt-doctor" invalid={!!errors.doctorId} loading={doctors.isPending}
    options={doctors.map((d) => ({ value: d.id, label: d.fullName, caption: d.department }))} {...field} />
)} />

import { DatePicker, DateTimePicker, MonthPicker } from "@/shared/components/date-picker";
<DatePicker id="adj-expiry" min={today} invalid={!!errors.expiryDate} {...register("expiryDate")} />  // never <Input type="date">
<MonthPicker id="att-month" value={month} onChange={(e) => setMonth(e.target.value)} />  // native value: YYYY-MM-DD / YYYY-MM-DDTHH:mm / YYYY-MM

import { Dialog } from "@/shared/components/dialog";
<Dialog open={open} onClose={close} title="Add department" footer={<Button type="submit" form="dept-form">Add department</Button>}>
  <form id="dept-form" onSubmit={onSubmit}>...</form>
</Dialog>

import { ConfirmDialog } from "@/shared/components/confirm-dialog";
<ConfirmDialog open={open} onClose={close} title="Remove document?" confirmLabel="Remove document" tone="danger" pending={m.isPending} error={m.error?.message} onConfirm={run}>
  It is kept for the record.
</ConfirmDialog>

import { StatusPill } from "@/shared/components/status-pill";
<StatusPill tone="success">Active</StatusPill>                         // info | primary | warning | success | critical | neutral

import { Alert } from "@/shared/components/alert";
<Alert tone="critical" title="Not saved">{message}</Alert>             // a title, then what to do next

import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
<Card title="Details" action={<Button variant="ghost" size="sm">Edit details</Button>}>
  <DetailList><DetailRow label="Phone">98765 43210</DetailRow></DetailList>
</Card>

import { PageHeader } from "@/shared/components/page-header";
<PageHeader title="Departments" description="Clinical and support departments" actions={<Button>Add department</Button>} />

import { PageSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
const showLoading = useMinimumLoading(query.isPending);
if (showLoading || query.isPending) return <PageSkeleton />;            // variant="patient" on patient screens

import { toast } from "@/shared/lib/toast";
toast("Vitals saved");                                                 // success; errors stay inline

import { PrintLayout } from "@/shared/components/print-layout";
<PrintLayout hospital={hospital} title="Prescription" backHref="/opd">...</PrintLayout>
```

`DataTable` has its own full example at the top of `data-table.tsx`.

## Page frame

| Component | File | What it is |
| --- | --- | --- |
| `StaffShell` | `staff-shell.tsx` | The frame of every staff screen: glass top bar (logo with heartbeat loader, account menu), sidebar grouped Home / Patients / Staff and access / Hospital setup, main area that rises in on each page change. |
| `PageHeader` | `page-header.tsx` | Page title, a short context line, and the page's actions on the right. |
| `HomeHero` | `home-hero.tsx` | Staff home welcome: greeting by time of day (letters roll in with GSAP SplitText), today's date, role and hospital, main actions. |
| `NotFoundView` | `not-found-view.tsx` | The "page not found" screen: a bouncing 404 whose zero beats, an ECG looking for a pulse, links home. |
| `ModuleDirectory` | `module-directory.tsx` | Home page list of every module the user can open, grouped like the sidebar, with a one-line description each. |
| `RequirePermission` | `require-permission.tsx` | Shows its children only with a permission; otherwise an explanation, or nothing with `fallback={null}`. |
| `PrintLayout` | `print-layout.tsx` | The frame of every print page (bill, receipt, prescription, lab report, discharge summary): hospital header with logo, title, Back and Print buttons hidden on paper. |

## Content

| Component | File | What it is |
| --- | --- | --- |
| `Card` | `card.tsx` | A titled section with an optional description and action. |
| `DetailList`, `DetailRow` | `detail-list.tsx` | Label / value rows of one record. Empty values show a dash. |
| `StatCard` | `stat-card.tsx` | One number with a label, icon and context line; with `href` the card is a link that lifts on hover. At most four in a row. |
| `CountUp` | `count-up.tsx` | A number that ticks up to its value with GSAP, formatted the Indian way; screen readers get the final number. |
| `DataTable` | `data-table.tsx` | The one table for every list, set entirely through props: columns, sorting (`sortKey` on a column; `sort`/`onSortChange` for API sorting, `sortValue` to sort on screen), row `actions`, clickable rows (`rowHref`), `toolbar` (search, filters), `pagination`, `loading`, `busy`, `error`, `emptyMessage`. Usage example at the top of the file. |
| `Pagination` | `pagination.tsx` | "1–25 of 340" with Previous / Next. |
| `Tabs` | `tabs.tsx` | Accessible tabs (arrow keys); the underline glides to the chosen tab and the panel slides in from that side. |
| `PatientBanner` | `patient-banner.tsx` | Sticky banner on every patient screen: name, sex, age, MRN, blood group, allergies (never blank). |
| `StatusPill` | `status-pill.tsx` | The state of a record in a word, with the design system's tone (info, primary, warning, success, critical, neutral). |
| `TriageChip` | `triage-chip.tsx` | A Manchester triage level as number and name together ("2 Very urgent"), on the fixed `triage-*` colours; `showTarget` adds the target wait. Triage only. |
| `Alert` | `alert.tsx` | A message about the screen: a bold title and what to do next. |

## Forms and actions

| Component | File | What it is |
| --- | --- | --- |
| `Button`, `buttonClass` | `button.tsx` | Primary, secondary, ghost, danger; `buttonClass` styles a `Link` as a button. |
| `Field`, `Input`, `Select`, `Checkbox` | `field.tsx` | A label, the control, then a hint or an error. `Select` is the native dropdown with a chevron, for short fixed lists (status, gender, payment mode); used with `{...register()}`, its `className` sizes it. |
| `Combobox` | `combobox.tsx` | A searchable pick-list for long lists (doctors, services, tariffs, companies, departments, logins), on the WAI-ARIA combobox pattern: type to filter, arrow keys, Enter, Escape. Each option has a label, an optional caption line and can be disabled; `loading` shows placeholder rows, `emptyMessage` says what to do when nothing matches. With React Hook Form through `Controller` (`{...field}`). For server search pass `onSearchChange` and the found `options` (shown as given), and `selectedLabel` for a current value not among them. |
| `SignaturePad` | `signature-pad.tsx` | Signing with a finger, stylus or mouse; gives a PNG (black on white in both themes) or null when cleared. |
| `SearchInput` | `search-input.tsx` | The search box above lists. |
| `Dialog` | `dialog.tsx` | A modal on the native `<dialog>`, with title, body and footer buttons. |
| `ConfirmDialog` | `confirm-dialog.tsx` | The "Are you sure?" step: title, short explanation, Cancel and one confirm button (`tone` primary or danger, `pending` disables it, `error` shows an Alert). Use it instead of hand-building a Dialog for any yes/no step. |

## Feedback and loading

| Component | File | What it is |
| --- | --- | --- |
| `Toaster` (+ `toast()` in `shared/lib/toast.ts`) | `toaster.tsx` | Short success messages bottom-right ("Vitals saved"). Errors stay inline, never in a toast. |
| `HealingLoader` | `healing-loader.tsx` + `healing-loader.module.scss` | Hospital's loading animation: a nurse writing notes by the bed, a patient breathing, IV drip, heart monitor, rising hearts, and every few seconds a pulse check (the patient sits up, the nurse walks over and takes the pulse, the monitor counts up, a heart bubble). Sizes `sm`, `md`, `lg` (with rotating messages). |
| `Skeleton`, `SkeletonList`, `CardSkeleton`, `ContentSkeleton`, `PageSkeleton` | `skeleton.tsx` | Grey placeholders in the shape of what is loading. `ContentSkeleton` and `PageSkeleton` carry the HealingLoader. |

## Hooks

`useMinimumLoading` (`shared/hooks/use-minimum-loading.ts`) keeps a loader on screen for at least `IN_PAGE_LOADER_MIN_MS` (0.5 s) once it has appeared (the app-start loader in `SessionGate`: `LOADER_MIN_MS`, 1.5 s); `DataTable`, `StatCard` and `SessionsList` use it inside, screens with their own skeleton call it themselves.

### Lists

`useListState` (`shared/hooks/use-list-state.ts`) keeps a paginated list's page, search, filters and sort, and gives the query to send. Changing the search, a filter or the sort goes back to page 1. Every list page uses it with `DataTable`.

## Where to change what

| To change | Edit |
| --- | --- |
| Colours, fonts, type sizes, both themes | `app/globals.css` (tokens at the top) |
| Sidebar links, their icons, home page descriptions | `shared/config/navigation.ts` |
| The loader's drawing | `healing-loader.tsx` (the SVG) |
| The loader's colours and timing | `healing-loader.module.scss` (variables at the top) |
| The loader's pulse-check story | `usePulseCheckStory` in `healing-loader.tsx` (one GSAP timeline) |
| How long a loader stays at least | `IN_PAGE_LOADER_MIN_MS` (in a page) and `LOADER_MIN_MS` (app start) in `shared/hooks/use-minimum-loading.ts` |
| Motion timing (easing, springs) | `shared/lib/motion.ts` |
| Row rise-in, logo heartbeat and ECG, water line | keyframes in `app/globals.css` |
| Page cascade, sidebar highlight | `staff-shell.tsx` (Framer Motion) |
| The theme-change liquid | `shared/lib/theme-transition.ts` (GSAP) |
| Toast duration and how many stack | `shared/lib/toast.ts` |

## Adding a component here

1. Only if two or more features need it; otherwise keep it in the feature.
2. One file, named after the component in kebab-case (`stat-card.tsx` exports `StatCard`).
3. Start the file with a comment: what it is, and a one-line usage example.
4. Tailwind with the token classes. A `.module.scss` next to it only for complex animation (decision 0012).
5. Add a row to this catalogue.

**Loader rule:** never wrap `HealingLoader` in its own `bg-surface`/bordered box. Pages use `PageSkeleton`/`ContentSkeleton` (md loader floating, transparent, over faint skeleton shapes); cards, tabs and dialogs use `PanelLoader` (sm, transparent, stable min-height).

### Select (dropdown)

`Select` (`select.tsx`, re-exported from `field.tsx`): the design-system dropdown used by every short fixed list. Same props as before (`<select>` attributes + `invalid`, `ref`, `<option>`/`<optgroup>` children; `className` sizes the wrapper). A real native `<select>` stays in the page, visually hidden but focusable and labelled, so `register()`, `<label htmlFor>`, form submit and `user.selectOptions` work unchanged; the visible trigger and the popover list are `aria-hidden`, opened by mouse or by arrows/Enter/Space on the focused select. The list: check on the selected row, disabled rows greyed, group labels, scrolls, opens up or down, type-ahead, Home/End, Esc/Tab/outside click close. Picks go through the native setter plus bubbling `input`/`change`; outside writes (`setValue`, `reset`, controlled `value`) update the trigger. Tests: `select.test.tsx`.
