// Shared timing for every animation in the app (decision 0013), so motion feels like one system.
// Routine UI motion stays under half a second: staff move through hundreds of screens a shift.

// A quick start and a long, soft landing.
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

// Things that move to a new place (the sidebar highlight, the tab underline, toasts).
export const SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.8 } as const;

// A small, lively bounce for things that pop in (dialogs, cards under the mouse).
export const SPRING_SOFT = { type: "spring", stiffness: 260, damping: 22 } as const;

// True when the user's system asks for less motion. Read at the moment of animating, never
// during render (Cache Components).
export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
