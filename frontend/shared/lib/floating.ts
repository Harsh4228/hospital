import type { CSSProperties } from "react";

// Where a dropdown list or calendar popover goes, as fixed coordinates next to its control.
// Fixed positioning lets the popover escape a scrolling container (a Dialog's body, a card)
// that would otherwise clip it, so the whole list stays visible. Measure in an event or effect,
// never during render.
export interface FloatingPlacement {
  style: CSSProperties;
  side: "down" | "up";
}

export function placeBelowOrAbove(anchor: HTMLElement, { gap = 4, wanted = 300, matchWidth = true } = {}): FloatingPlacement {
  const rect = anchor.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom;
  const side = below < wanted && rect.top > below ? "up" : "down";
  const room = Math.max(120, (side === "down" ? below : rect.top) - gap - 8);
  const style: CSSProperties = {
    position: "fixed",
    left: Math.max(8, Math.min(rect.left, window.innerWidth - 8 - (matchWidth ? rect.width : 288))),
    maxHeight: room,
    ...(matchWidth ? { minWidth: rect.width } : {}),
    ...(side === "down" ? { top: rect.bottom + gap } : { bottom: window.innerHeight - rect.top + gap }),
  };
  return { style, side };
}

// Re-place while open: any scroll (a dialog body, the page) or a resize moves the control.
export function followAnchor(update: () => void) {
  window.addEventListener("scroll", update, true);
  window.addEventListener("resize", update);
  return () => {
    window.removeEventListener("scroll", update, true);
    window.removeEventListener("resize", update);
  };
}
