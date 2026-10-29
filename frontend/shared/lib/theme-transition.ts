"use client";

import { gsap } from "./gsap";

// The night-shift / day theme change: a liquid in the new theme's colours, led by a teal crest
// and full of rising bubbles, floods the screen; the theme switches underneath while it covers
// everything; then the liquid carries on and drains away, revealing the new theme. Night rises
// from the bottom, day pours from the top. About a second; callers skip it under reduced motion.

const POINTS = 24; // wave resolution across the screen

// A wavy horizontal edge at height `edge` (0 top, 100 bottom), filled towards `fillTo`.
function wave(edge: number, phase: number, amplitude: number, fillTo: 0 | 100) {
  let d = `M0 ${fillTo} L0 ${edge}`;
  for (let i = 0; i <= POINTS; i++) {
    const x = (i / POINTS) * 100;
    const y = edge + Math.sin((i / POINTS) * Math.PI * 3 + phase) * amplitude + Math.sin((i / POINTS) * Math.PI * 7 - phase * 1.7) * amplitude * 0.35;
    d += ` L${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return `${d} L100 ${fillTo} Z`;
}

function element<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string>) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  return el;
}

let running: gsap.core.Timeline | null = null;

export function playThemeTransition(theme: "light" | "dark", switchTheme: () => void) {
  // A second click while the liquid is moving: finish the first change at once.
  running?.progress(1);

  // The overlay carries the new theme's tokens (data-theme-scope, see globals.css), so it is
  // painted in the colours the page is about to switch to.
  const overlay = document.createElement("div");
  overlay.dataset.themeScope = theme;
  overlay.setAttribute("aria-hidden", "true");
  overlay.style.cssText = "position:fixed;inset:0;z-index:9999;pointer-events:none;";
  const svg = element("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", width: "100%", height: "100%" });
  // Day pours from the top: the same drawing, flipped.
  if (theme === "light") svg.style.transform = "scaleY(-1)";
  const crest = element("path", { fill: "var(--primary)", opacity: "0.9" });
  const body = element("path", { fill: "var(--ground)" });
  const bubbles = Array.from({ length: 14 }, (_, i) =>
    element("circle", {
      cx: String(4 + ((i * 37) % 92)),
      cy: "112",
      r: String(0.6 + ((i * 13) % 5) * 0.35),
      fill: "var(--primary-soft)",
      stroke: "var(--primary)",
      "stroke-width": "0.15",
    }),
  );
  svg.append(crest, body, ...bubbles);
  overlay.append(svg);
  document.body.append(overlay);

  // Edge positions in viewBox units: 110 is below the screen, -12 above it.
  const state = { edge: 110, phase: 0, amplitude: 4 };
  // The crest leads the flood and trails the drain, as a teal fringe on the moving edge.
  const draw = (fillTo: 0 | 100) => {
    crest.setAttribute("d", wave(state.edge + (fillTo === 100 ? -5 : 5), state.phase + 0.6, state.amplitude * 1.15, fillTo));
    body.setAttribute("d", wave(state.edge, state.phase, state.amplitude, fillTo));
  };

  running = gsap
    .timeline({
      onComplete: () => {
        overlay.remove();
        running = null;
      },
    })
    // 1. The flood: the liquid rises and covers the screen, waves rolling.
    .to(state, { edge: -12, phase: Math.PI * 4, amplitude: 6, duration: 0.55, ease: "power2.in", onUpdate: () => draw(100) })
    .to(bubbles, { attr: { cy: -8 }, duration: 0.9, ease: "power1.in", stagger: { each: 0.03, from: "random" } }, 0.05)
    // 2. Fully covered: switch the theme underneath.
    .add(switchTheme)
    // 3. The drain: the liquid keeps moving and leaves past the far edge.
    .set(state, { edge: 112 })
    .to(state, { edge: -14, phase: Math.PI * 8, amplitude: 2, duration: 0.55, ease: "power2.out", onUpdate: () => draw(0) });
}
