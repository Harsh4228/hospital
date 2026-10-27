# 0012. SCSS modules for animated components, Tailwind for everything else

Date: 2026-10-27 · Status: Accepted

## Context

The web app is styled with Tailwind CSS and the design tokens in `frontend/app/globals.css` (decision 0005). The product owner asked for richer motion, starting with Hospital's own loading animation (`HealingLoader`: a patient in bed, an IV drip, a heart monitor). A scene like that has many parts, each with its own keyframes and timing. Written as Tailwind arbitrary values it becomes long, unreadable class strings, and the keyframes end up global in `globals.css`.

Tailwind v4 does not run inside Sass, so the two cannot be mixed in one file.

## Decision

- `sass` is a frontend dev dependency (pinned `^1.105.1`). Next.js compiles `.scss` natively.
- **Tailwind stays the default** for layout, spacing, colour and ordinary components.
- **A `.module.scss` file is used only for a component with complex animation or illustration**, next to the component: `shared/components/healing-loader.tsx` + `healing-loader.module.scss`. CSS Modules scope its class names and keyframes to that component.
- SCSS files use the design tokens as CSS variables (`var(--primary)`), never raw hex, so the night-shift theme keeps working. They do not use Tailwind directives (`@apply`, `@theme`).
- Every endless animation goes through a mixin that turns it off under `prefers-reduced-motion`.
- `@parcel/watcher` (Sass's optional file watcher, used only by its own `--watch` command) is declined in `allowScripts`, so installs stay quiet.

## Consequences

- Animated pieces are readable and editable: variables for timing, mixins for repeated styles, nesting by part of the scene.
- Two styling systems exist. The rule above keeps SCSS to a few files; a plain component in SCSS would be a review comment.
- Global keyframes for small shared motions (rising content, the logo heartbeat, the theme change) stay in `globals.css`, because Tailwind classes reference them by name.
