"use client";

import { useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY as STORAGE_KEY } from "./theme-boot";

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

// The new theme flows over the old one like water behind a wavy front: night pours down from
// the top, day rises from the bottom (the wave is drawn in globals.css). Browsers without view
// transitions, and users who turned animations off, get the change at once.
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduceMotion) {
    setTheme(theme);
    return;
  }
  root.dataset.themeFlow = theme === "dark" ? "down" : "up";
  const transition = document.startViewTransition(() => setTheme(theme));
  void transition.finished.finally(() => delete root.dataset.themeFlow);
}
