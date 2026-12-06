"use client";

import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { ChevronDown, Menu, X } from "lucide-react";
import { animate, stagger } from "motion";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { NAVIGATION } from "@/shared/config/navigation";
import { EASE_OUT, prefersReducedMotion, SPRING } from "@/shared/lib/motion";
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

// The logo is alive: the cross beats like a heart and an ECG trace runs beside it, all the time.
// While the app loads or saves, both speed up (and screen readers hear "Loading"). Under reduced
// motion the trace shows still.
function Logo({ busy }: { busy: boolean }) {
  return (
    <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-primary">
      <span
        aria-hidden
        className={`relative size-[22px] rounded-sm bg-primary ${busy ? "motion-safe:animate-[heartbeat_0.7s_ease-in-out_infinite]" : "motion-safe:animate-[heartbeat_1.6s_ease-in-out_infinite]"}`}
      >
        <span className="absolute top-[5px] left-[9px] h-3 w-1 bg-on-primary" />
        <span className="absolute top-[9px] left-[5px] h-1 w-3 bg-on-primary" />
      </span>
      Hospital
      <svg
        aria-hidden
        viewBox="0 0 56 16"
        className={`h-4 w-14 transition-opacity duration-300 ${busy ? "opacity-100" : "opacity-70"}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M0 8h14l3-5 4 11 4-13 4 15 3-8h24"
          pathLength={100}
          className={`[stroke-dasharray:100] ${busy ? "motion-safe:animate-[ecg_0.9s_linear_infinite]" : "motion-safe:animate-[ecg_2.2s_linear_infinite]"}`}
        />
      </svg>
      <span role="status" className="sr-only">
        {busy ? "Loading" : ""}
      </span>
    </Link>
  );
}

// A small dot on the clicked link while its page is still on the way.
function PendingDot() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={`relative ml-auto size-1.5 shrink-0 rounded-pill bg-primary transition-opacity motion-safe:animate-pulse motion-reduce:transition-none ${pending ? "opacity-100" : "opacity-0"}`}
    />
  );
}

function matches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

// The most specific matching link is active: on /patients/new that is "Register patient", not "Patients".
function activeHref(pathname: string) {
  return NAVIGATION.flatMap((g) => g.items)
    .filter((item) => matches(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

// Which sidebar groups the user has closed, kept in localStorage and shared by the desktop
// sidebar and the mobile menu. Read through useSyncExternalStore, never during render.
const COLLAPSED_KEY = "hospital.sidebar.collapsed";
const collapsedListeners = new Set<() => void>();
let collapsedRaw: string | null = null;
let collapsedCache: string[] = [];
const NONE: string[] = [];

function readCollapsed(): string[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(COLLAPSED_KEY);
  } catch {
    raw = null;
  }
  if (raw !== collapsedRaw) {
    collapsedRaw = raw;
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      collapsedCache = Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
    } catch {
      collapsedCache = [];
    }
  }
  return collapsedCache;
}

function writeCollapsed(labels: string[]) {
  try {
    window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify(labels));
  } catch {
    // Storage blocked (private window): the choice lasts until reload only.
    collapsedRaw = JSON.stringify(labels);
    collapsedCache = labels;
  }
  collapsedListeners.forEach((listener) => listener());
}

function subscribeCollapsed(listener: () => void) {
  collapsedListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === COLLAPSED_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    collapsedListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function useCollapsedGroups() {
  return useSyncExternalStore(subscribeCollapsed, readCollapsed, () => NONE);
}

function Sidebar({ id, onNavigate }: { id: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { permissions } = useSessionInfo();
  const current = activeHref(pathname);
  const collapsed = useCollapsedGroups();
  const reduceMotion = useReducedMotion();
  const baseId = useId();
  const groups = useMemo(
    () =>
      NAVIGATION.map((group) => ({
        ...group,
        items: group.items.filter((item) => !item.permission || permissions.has(item.permission)),
      })).filter((group) => group.items.length > 0),
    [permissions],
  );
  const labelled = groups.flatMap((group) => (group.label ? [group.label] : []));
  // The group holding the current page is always open, so the page is always in view.
  const activeGroup = groups.find((group) => group.items.some((item) => item.href === current))?.label;
  const isOpen = (label: string) => label === activeGroup || !collapsed.includes(label);
  const allOpen = labelled.every(isOpen);

  const toggle = (label: string) => {
    writeCollapsed(collapsed.includes(label) ? collapsed.filter((l) => l !== label) : [...collapsed, label]);
  };
  const toggleAll = () => writeCollapsed(allOpen ? labelled : []);

  return (
    <LayoutGroup id={id}>
    <nav aria-label="Main" className="flex flex-col gap-1 px-2 py-3">
      {labelled.length > 0 && (
        <button
          type="button"
          onClick={toggleAll}
          className="self-end rounded-sm px-2 py-0.5 text-eyebrow font-medium text-ink-muted hover:text-primary"
        >
          {allOpen ? "Collapse all" : "Expand all"}
        </button>
      )}
      {groups.map((group, index) => {
        const label = group.label;
        const open = !label || isOpen(label);
        const listId = `${baseId}-group-${index}`;
        const links = group.items.map((item) => {
            const active = item.href === current;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                title={item.description}
                className={`group relative flex min-h-9 items-center gap-2.5 rounded-sm px-3 text-[14px] transition-colors ${
                  active ? "font-semibold text-primary" : "text-ink hover:bg-surface hover:text-primary"
                }`}
              >
                {/* The highlight glides from the old page's link to the new one. */}
                {active && (
                  <motion.span layoutId="sidebar-active" transition={SPRING} aria-hidden className="absolute inset-0 rounded-sm bg-primary-soft">
                    <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-sm bg-primary" />
                  </motion.span>
                )}
                <Icon size={20} strokeWidth={1.75} aria-hidden className="relative shrink-0 transition-transform group-hover:scale-110" />
                <span className="relative truncate">{item.label}</span>
                <PendingDot />
              </Link>
            );
          });
        return (
          <div key={label ?? "top"} className={`flex flex-col gap-0.5 ${index > 0 ? "mt-2 border-t border-border pt-2" : ""}`}>
            {label ? (
              <>
                <h2>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={listId}
                    onClick={() => toggle(label)}
                    className="flex w-full items-center gap-2 rounded-sm px-3 py-1 text-left text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase hover:text-primary"
                  >
                    <span className="flex-1 truncate">{label}</span>
                    <motion.span
                      aria-hidden
                      className="flex shrink-0"
                      initial={false}
                      animate={{ rotate: open ? 0 : -90 }}
                      transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }}
                    >
                      <ChevronDown size={16} strokeWidth={1.75} />
                    </motion.span>
                  </button>
                </h2>
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      key="items"
                      id={listId}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT }}
                      className="flex flex-col gap-0.5 overflow-hidden"
                    >
                      {links}
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            ) : (
              links
            )}
          </div>
        );
      })}
    </nav>
    </LayoutGroup>
  );
}

// The frame for every staff screen: 52px top bar, 208px sidebar, main area on ground.
// Below 1024px the sidebar opens from a menu button.
// `notifications` is the bell, passed in by the dashboard layout (shared never imports features).
export function StaffShell({ userMenu, notifications, children }: { userMenu: ReactNode; notifications?: ReactNode; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const busy = useBusy();
  const pathname = usePathname();
  const mainRef = useRef<HTMLElement>(null);

  // Each new page arrives as a cascade: its sections rise out of a soft blur one after another.
  // Animated in place rather than by remounting, because Cache Components keep visited pages
  // mounted with their state.
  useEffect(() => {
    const main = mainRef.current;
    if (!main || prefersReducedMotion()) return;
    const sections = Array.from(main.children) as HTMLElement[];
    const controls = animate(
      sections,
      { opacity: [0, 1], y: [18, 0], filter: ["blur(6px)", "blur(0px)"] },
      { duration: 0.45, ease: EASE_OUT, delay: stagger(0.06) },
    );
    // A leftover filter or transform, even "blur(0px)", breaks sticky and fixed positioning
    // inside the section (the patient banner), so clear both once the cascade ends.
    const clear = () => sections.forEach((el) => Object.assign(el.style, { filter: "", transform: "", opacity: "" }));
    void controls.then(clear);
    return () => {
      controls.stop();
      clear();
    };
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
        {notifications}
        {userMenu}
      </header>

      <aside className="hidden border-r border-border bg-surface-sunken lg:block print:hidden">
        <div className="sticky top-[52px] max-h-[calc(100vh-52px)] overflow-y-auto">
          <Sidebar id="sidebar-desktop" />
        </div>
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 top-[52px] z-10 lg:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink/40" onClick={() => setMenuOpen(false)} />
          <aside className="relative h-full w-[260px] overflow-y-auto border-r border-border bg-surface-sunken">
            <Sidebar id="sidebar-menu" onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      )}

      <main ref={mainRef} className="flex min-w-0 flex-col gap-4 p-4 sm:p-6 print:col-span-full print:p-0">{children}</main>
    </div>
  );
}
