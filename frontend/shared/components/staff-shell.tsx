"use client";

import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NAVIGATION } from "@/shared/config/navigation";
import { useSessionInfo } from "@/shared/lib/session-context";

// True while anything loads or saves, after a short delay so quick requests do not flicker.
function useBusy(delayMs = 150) {
  const working = useIsFetching() + useIsMutating() > 0;
  const [waitedLongEnough, setWaitedLongEnough] = useState(false);
  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => setWaitedLongEnough(true), delayMs);
    return () => {
      clearTimeout(timer);
      setWaitedLongEnough(false);
    };
  }, [working, delayMs]);
  return working && waitedLongEnough;
}

// While the app loads or saves, the cross in the logo beats like a heart and a short ECG trace
// runs beside it. Without motion (reduced-motion setting) the trace just shows, still.
function Logo({ busy }: { busy: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold text-primary">
      <span aria-hidden className={`relative size-[22px] rounded-sm bg-primary ${busy ? "motion-safe:animate-[heartbeat_1.1s_ease-in-out_infinite]" : ""}`}>
        <span className="absolute top-[5px] left-[9px] h-3 w-1 bg-on-primary" />
        <span className="absolute top-[9px] left-[5px] h-1 w-3 bg-on-primary" />
      </span>
      Hospital
      <svg
        aria-hidden
        viewBox="0 0 56 16"
        className={`h-4 w-14 transition-opacity duration-200 ${busy ? "opacity-100" : "opacity-0"}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M0 8h14l3-5 4 11 4-13 4 15 3-8h24"
          pathLength={100}
          className="[stroke-dasharray:100] motion-safe:animate-[ecg_1.4s_linear_infinite]"
        />
      </svg>
      <span role="status" className="sr-only">
        {busy ? "Loading" : ""}
      </span>
    </Link>
  );
}

function matches(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

// The most specific matching link is active: on /patients/new that is "Register patient", not "Patients".
function activeHref(pathname: string) {
  return NAVIGATION.flatMap((g) => g.items)
    .filter((item) => matches(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { permissions } = useSessionInfo();
  const current = activeHref(pathname);
  const groups = NAVIGATION.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.permission || permissions.has(item.permission)),
  })).filter((group) => group.items.length > 0);

  return (
    <nav aria-label="Main" className="flex flex-col gap-1 px-2 py-3">
      {groups.map((group, index) => (
        <div key={group.label ?? "top"} className={`flex flex-col gap-0.5 ${index > 0 ? "mt-2 border-t border-border pt-3" : ""}`}>
          {group.label && <h2 className="px-3 pb-1 text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase">{group.label}</h2>}
          {group.items.map((item) => {
            const active = item.href === current;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                title={item.description}
                className={`relative flex min-h-9 items-center gap-2.5 rounded-sm px-3 text-[14px] transition-colors ${
                  active ? "bg-primary-soft font-semibold text-primary" : "text-ink hover:bg-surface hover:text-primary"
                }`}
              >
                {active && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-sm bg-primary" />}
                <Icon size={20} strokeWidth={1.75} aria-hidden className="shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

// The frame for every staff screen: 52px top bar, 208px sidebar, main area on ground.
// Below 1024px the sidebar opens from a menu button.
export function StaffShell({ userMenu, children }: { userMenu: ReactNode; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const busy = useBusy();
  const pathname = usePathname();
  const mainRef = useRef<HTMLElement>(null);

  // Each new page rises into place. Animated in place rather than by remounting, because
  // Cache Components keep visited pages mounted with their state.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    mainRef.current?.animate(
      [
        { opacity: 0, transform: "translateY(12px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [pathname]);

  return (
    <div className="grid min-h-full grid-rows-[52px_1fr] lg:grid-cols-[208px_1fr] print:block">
      {/* Frosted glass: the page blurs behind the bar as it scrolls under it, and a slow line of
          light flows along the bottom edge like water. */}
      <header className="sticky top-0 z-20 col-span-full flex items-center gap-4 border-b border-border bg-surface/75 px-4 backdrop-blur-xl backdrop-saturate-150 print:hidden">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -bottom-px h-px bg-[linear-gradient(90deg,transparent_0%,var(--primary)_50%,transparent_100%)] bg-size-[40%_100%] bg-no-repeat opacity-60 motion-safe:animate-[water-line_9s_ease-in-out_infinite] motion-reduce:hidden"
        />
        <button
          type="button"
          className="rounded-sm p-1 lg:hidden"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
        </button>
        <Logo busy={busy} />
        <span className="flex-1" />
        {userMenu}
      </header>

      <aside className="hidden border-r border-border bg-surface-sunken lg:block print:hidden">
        <div className="sticky top-[52px] max-h-[calc(100vh-52px)] overflow-y-auto">
          <Sidebar />
        </div>
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 top-[52px] z-10 lg:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink/40" onClick={() => setMenuOpen(false)} />
          <aside className="relative h-full w-[260px] overflow-y-auto border-r border-border bg-surface-sunken">
            <Sidebar onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      )}

      <main ref={mainRef} className="flex min-w-0 flex-col gap-4 p-4 sm:p-6 print:col-span-full print:p-0">{children}</main>
    </div>
  );
}
