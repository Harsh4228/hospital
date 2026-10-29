"use client";

import { useSyncExternalStore } from "react";
import { prefersReducedMotion } from "./motion";
import { THEME_STORAGE_KEY as STORAGE_KEY } from "./theme-boot";
import { playThemeTransition } from "./theme-transition";

// Night-shift dark theme: a per-user choice kept in this browser, applied as data-theme on <html>.
export type Theme = "light" | "dark";

const CHANGE_EVENT = "hospital-theme-change";

function readTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, readTheme, () => "light");
}

function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

// The new theme floods the screen as a liquid and drains away (theme-transition.ts, GSAP).
// Users who turned animations off get the change at once.
export function applyTheme(theme: Theme) {
  if (prefersReducedMotion()) {
    setTheme(theme);
    return;
  }
  playThemeTransition(theme, () => setTheme(theme));
}
