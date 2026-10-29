"use client";

import { useRef } from "react";
import { gsap, useGSAP } from "@/shared/lib/gsap";
import { prefersReducedMotion } from "@/shared/lib/motion";

// CountUp: a number that ticks up to its value (and from the old value to a new one when it
// changes), formatted the Indian way (1,20,450). Shows the final number at once under reduced
// motion, and screen readers only ever get the final number.
//
//   <StatCard value={<CountUp value={1204} />} ... />
export function CountUp({ value, duration = 1.1 }: { value: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const format = (n: number) => Math.round(n).toLocaleString("en-IN");

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      if (prefersReducedMotion()) {
        shown.current = value;
        el.textContent = format(value);
        return;
      }
      const counter = { n: shown.current };
      gsap.to(counter, {
        n: value,
        duration,
        ease: "power3.out",
        onUpdate: () => {
          shown.current = counter.n;
          el.textContent = format(counter.n);
        },
      });
    },
    { dependencies: [value, duration] },
  );

  return (
    <>
      <span ref={ref} aria-hidden>
        {format(0)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
