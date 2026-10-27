# 0005. UI components built from the Hospital design system

Date: 2026-10-21 · Status: Accepted

## Context

The first architecture guide named shadcn/ui. Since then the Hospital design system ([design-system/](../design-system/)) defines the exact components, tokens and states for clinical screens: calm colours, borders not shadows, IBM Plex type, a night-shift theme and a fixed tone for each status.

## Decision

- The design tokens are CSS variables in `frontend/app/globals.css`, mapped into Tailwind's theme (`bg-surface`, `text-ink-muted`, `border-border-strong`, ...).
- Components are built in `frontend/shared/components/`: Button, Field, Input, Select, Checkbox, DataTable, Pagination, Dialog (on the native `<dialog>`), StatusPill, Alert, StatCard, PageHeader, StaffShell.
- shadcn/ui is not installed. Its default look (shadows, radius, colours) would have to be undone on every component.

## Consequences

- The UI matches the design system exactly, and there are few dependencies.
- Complex widgets (combobox, date-range picker, popover) must be built or added deliberately. If one is needed, prefer a headless library and style it with the tokens.
- No raw hex colours in components, so the dark theme keeps working.
