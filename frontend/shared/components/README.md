# Shared components

Building blocks used by more than one feature. Each file holds one component (or a small family) and starts with a comment saying what it is and how to use it. They follow the Hospital design system (`docs/design-system/`): design tokens only, borders not shadows, every status has a word.

Feature-specific components live in `features/<module>/components/` instead, and are used through that feature's `index.ts`.

## Page frame

| Component | File | What it is |
| --- | --- | --- |
| `StaffShell` | `staff-shell.tsx` | The frame of every staff screen: glass top bar (logo with heartbeat loader, account menu), sidebar grouped Home / Patients / Staff and access / Hospital setup, main area that rises in on each page change. |
| `PageHeader` | `page-header.tsx` | Page title, a short context line, and the page's actions on the right. |
| `HomeHero` | `home-hero.tsx` | Home page welcome: greeting by time of day, today's date, role and hospital, main actions. |
| `ModuleDirectory` | `module-directory.tsx` | Home page list of every module the user can open, grouped like the sidebar, with a one-line description each. |
| `RequirePermission` | `require-permission.tsx` | Shows its children only with a permission; otherwise an explanation, or nothing with `fallback={null}`. |

## Content

| Component | File | What it is |
| --- | --- | --- |
| `Card` | `card.tsx` | A titled section with an optional description and action. |
| `DetailList`, `DetailRow` | `detail-list.tsx` | Label / value rows of one record. Empty values show a dash. |
| `StatCard` | `stat-card.tsx` | One number with a label, icon and context line; with `href` the card is a link. At most four in a row. |
| `DataTable` | `data-table.tsx` | The one table for every list, set entirely through props: columns, sorting (`sortKey` on a column; `sort`/`onSortChange` for API sorting, `sortValue` to sort on screen), row `actions`, clickable rows (`rowHref`), `toolbar` (search, filters), `pagination`, `loading`, `busy`, `error`, `emptyMessage`. Usage example at the top of the file. |
| `Pagination` | `pagination.tsx` | "1–25 of 340" with Previous / Next. |
| `Tabs` | `tabs.tsx` | Accessible tabs (arrow keys); the panel rises in on change. |
| `PatientBanner` | `patient-banner.tsx` | Sticky banner on every patient screen: name, sex, age, MRN, blood group, allergies (never blank). |
| `StatusPill` | `status-pill.tsx` | The state of a record in a word, with the design system's tone (info, primary, warning, success, critical, neutral). |
| `Alert` | `alert.tsx` | A message about the screen: a bold title and what to do next. |

## Forms and actions

| Component | File | What it is |
| --- | --- | --- |
| `Button`, `buttonClass` | `button.tsx` | Primary, secondary, ghost, danger; `buttonClass` styles a `Link` as a button. |
| `Field`, `Input`, `Select`, `Checkbox` | `field.tsx` | A label, the control, then a hint or an error. |
| `SearchInput` | `search-input.tsx` | The search box above lists. |
| `Dialog` | `dialog.tsx` | A modal on the native `<dialog>`, with title, body and footer buttons. |

## Feedback and loading

| Component | File | What it is |
| --- | --- | --- |
| `Toaster` (+ `toast()` in `shared/lib/toast.ts`) | `toaster.tsx` | Short success messages bottom-right ("Vitals saved"). Errors stay inline, never in a toast. |
| `HealingLoader` | `healing-loader.tsx` + `healing-loader.module.scss` | Hospital's loading animation: a nurse writing notes by the bed, a patient breathing, IV drip, heart monitor, rising hearts. Sizes `sm`, `md`, `lg` (with rotating messages). |
| `Skeleton`, `SkeletonList`, `CardSkeleton`, `ContentSkeleton`, `PageSkeleton` | `skeleton.tsx` | Grey placeholders in the shape of what is loading. `ContentSkeleton` and `PageSkeleton` carry the HealingLoader. |

## Hooks for lists

`useListState` (`shared/hooks/use-list-state.ts`) keeps a paginated list's page, search, filters and sort, and gives the query to send. Changing the search, a filter or the sort goes back to page 1. Every list page uses it with `DataTable`.

## Where to change what

| To change | Edit |
| --- | --- |
| Colours, fonts, type sizes, both themes | `app/globals.css` (tokens at the top) |
| Sidebar links, their icons, home page descriptions | `shared/config/navigation.ts` |
| The loader's drawing | `healing-loader.tsx` (the SVG) |
| The loader's colours and timing | `healing-loader.module.scss` (variables at the top) |
| Page / tab / row rise-in, logo heartbeat, water line, theme flow | keyframes in `app/globals.css` |
| How the theme change runs | `shared/lib/theme.ts` |
| Toast duration and how many stack | `shared/lib/toast.ts` |

## Adding a component here

1. Only if two or more features need it; otherwise keep it in the feature.
2. One file, named after the component in kebab-case (`stat-card.tsx` exports `StatCard`).
3. Start the file with a comment: what it is, and a one-line usage example.
4. Tailwind with the token classes. A `.module.scss` next to it only for complex animation (decision 0012).
5. Add a row to this catalogue.
