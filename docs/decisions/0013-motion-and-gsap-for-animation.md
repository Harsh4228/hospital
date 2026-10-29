# 0013. Framer Motion for UI motion, GSAP for timelines

Date: 2026-10-28 · Status: Accepted

## Context

The product owner asked for rich, memorable motion across the app: pages and tabs that arrive with life, a theme change that feels physical, a home page intro, and a loader that tells a little story (a nurse checking a patient's pulse). Plain CSS keyframes (used so far) cannot follow layout changes (a highlight gliding between sidebar links), animate elements as they leave, or sequence a multi-step story without becoming hard to read.

The staff app is used for hours at a time by busy, interrupted people, so motion must never slow work down.

## Decision

- **Framer Motion** (the `motion` package, `motion/react`) for component motion: page cascades, the sidebar and tab highlights (`layoutId`), toasts entering and leaving (`AnimatePresence`), dialogs, hover lifts, scroll reveals on the public site. `MotionProvider` wraps the app with `reducedMotion="user"`.
- **GSAP** (`gsap` + `@gsap/react`, imported only through `shared/lib/gsap.ts`, which registers `useGSAP` and `SplitText`) for timelines: the theme-change liquid (`shared/lib/theme-transition.ts`), the home and public-site intros (letter and word reveals), number count-ups (`CountUp`), and the loader's pulse-check story.
- One library per element: never let both set `transform` on the same node; wrap one inside the other instead.
- Shared timing lives in `shared/lib/motion.ts` (`EASE_OUT`, `SPRING`, `SPRING_SOFT`). Routine UI motion stays under about half a second; only the theme change (about one second) and intros run longer.
- Every animation stops under `prefers-reduced-motion`: Framer Motion through `MotionProvider`, GSAP code by checking `prefersReducedMotion()` first.
- Versions are pinned to releases at least two weeks old (`gsap` 3.15, `@gsap/react` 2.1, `motion` 14.2). All GSAP plugins, SplitText included, are free.

## Consequences

- Motion is consistent and readable: a story is one GSAP timeline, a glide is one `layoutId`.
- About 100 KB more JavaScript for two libraries. Acceptable for a staff app on hospital networks; revisit if the public site's load time matters more later.
- Code that mutates the DOM (SplitText) must not run on text React may update in place; key the element by its text (see `HomeHero`).
- Animation code needs the reduced-motion check in review, like accessibility.
