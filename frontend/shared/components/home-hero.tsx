"use client";

import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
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

  return (
    <section className="relative overflow-hidden rounded-md border border-border bg-surface p-5 sm:p-6">
      {/* A faint cross in the corner: the only decoration, kept behind the text. */}
      <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute -top-6 -right-6 size-40 text-primary-soft">
        <path fill="currentColor" d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" />
      </svg>
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          {date && <span className="font-mono text-label text-ink-muted">{date}</span>}
          <h1 className="text-page-title">
            {greeting}, {userName.split(" ")[0]}
          </h1>
          <span className="text-ink-muted">
            {roleName} · {hospital.name}
          </span>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </section>
  );
}
