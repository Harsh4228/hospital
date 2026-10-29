"use client";

import type { ReactNode } from "react";
import { useRef, useSyncExternalStore } from "react";
import { gsap, SplitText, useGSAP } from "@/shared/lib/gsap";
import { prefersReducedMotion } from "@/shared/lib/motion";
import { useSessionInfo } from "@/shared/lib/session-context";

// HomeHero: the welcome band at the top of the home page. "Good morning, Asha", today's date
// in the hospital's time zone, the user's role and hospital, and the page's main actions.
//
//   <HomeHero actions={<Link href="/patients/new">Register patient</Link>} />

const noSubscribe = () => () => {};

// The clock is read on the client only (Cache Components): the server render shows a plain
// "Welcome" and no date.
function useToday(timeZone: string) {
  return useSyncExternalStore(
    noSubscribe,
    () => {
      const now = new Date();
      const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(now));
      const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
      const date = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone }).format(now);
      return `${greeting}|${date}`;
    },
    () => "Welcome|",
  ).split("|") as [string, string];
}

export function HomeHero({ actions }: { actions?: ReactNode }) {
  const { userName, roleName, hospital } = useSessionInfo();
  const [greeting, date] = useToday(hospital.timezone);
  const scope = useRef<HTMLElement>(null);
  const firstName = userName.split(" ")[0];

  // The intro (GSAP): the greeting rolls in letter by letter, the cross spins in with an elastic
  // bounce and then sways gently, and the date, role and actions rise after it. It replays when
  // the greeting text settles on the client ("Welcome" becomes "Good morning").
  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const split = SplitText.create("[data-hero-title]", { type: "words,chars", mask: "words" });
      gsap
        .timeline({ defaults: { ease: "power3.out" } })
        .from(split.chars, { yPercent: 110, rotate: 8, opacity: 0, duration: 0.6, stagger: 0.02, ease: "back.out(1.7)" })
        .from("[data-hero-cross]", { rotate: -140, scale: 0.4, opacity: 0, duration: 1.3, ease: "elastic.out(1, 0.55)" }, 0)
        .from("[data-hero-rise]", { y: 12, opacity: 0, duration: 0.5, stagger: 0.08 }, 0.25)
        .to("[data-hero-cross]", { rotate: "+=10", y: 6, duration: 4, ease: "sine.inOut", yoyo: true, repeat: -1 });
    },
    { scope, dependencies: [greeting, firstName], revertOnUpdate: true },
  );

  return (
    <section ref={scope} className="relative overflow-hidden rounded-md border border-border bg-surface p-5 sm:p-6">
      {/* A faint cross in the corner: the only decoration, kept behind the text. */}
      <svg data-hero-cross aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute -top-6 -right-6 size-40 text-primary-soft">
        <path fill="currentColor" d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" />
      </svg>
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          {date && (
            <span data-hero-rise className="font-mono text-label text-ink-muted">
              {date}
            </span>
          )}
          {/* SplitText rewrites this text into letters, so React must never edit it in place: the
              key gives each greeting its own element, swapped whole when the text changes. */}
          <h1 className="text-page-title">
            <span key={`${greeting} ${firstName}`} data-hero-title className="block">
              {greeting}, {firstName}
            </span>
          </h1>
          <span data-hero-rise className="text-ink-muted">
            {roleName} · {hospital.name}
          </span>
        </div>
        {actions && (
          <div data-hero-rise className="flex flex-wrap gap-2">
            {actions}
          </div>
        )}
      </div>
    </section>
  );
}
