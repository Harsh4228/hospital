"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { NAVIGATION } from "@/shared/config/navigation";
import { useSessionInfo } from "@/shared/lib/session-context";

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold text-primary">
      <span aria-hidden className="relative size-[22px] rounded-sm bg-primary">
        <span className="absolute top-[5px] left-[9px] h-3 w-1 bg-on-primary" />
        <span className="absolute top-[9px] left-[5px] h-1 w-3 bg-on-primary" />
      </span>
      Hospital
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
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5 px-2 py-4">
      {NAVIGATION.map((group) => {
        const items = group.items.filter((item) => !item.permission || permissions.has(item.permission));
        if (items.length === 0) return null;
        return (
          <div key={group.label} className="flex flex-col gap-0.5">
            <span className="px-3 pt-3 pb-1 text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase">{group.label}</span>
            {items.map((item) => {
              const active = item.href === current;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2 rounded-sm px-3 py-1.5 text-[14px] ${active ? "bg-primary-soft font-semibold text-primary" : "text-ink hover:bg-surface"}`}
                >
                  <Icon size={20} strokeWidth={1.75} aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

// The frame for every staff screen: 52px top bar, 208px sidebar, main area on ground.
// Below 1024px the sidebar opens from a menu button.
export function StaffShell({ userMenu, children }: { userMenu: ReactNode; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { hospital } = useSessionInfo();

  return (
    <div className="grid min-h-full grid-rows-[52px_1fr] lg:grid-cols-[208px_1fr] print:block">
      <header className="sticky top-0 z-20 col-span-full flex items-center gap-4 border-b border-border bg-surface px-4 print:hidden">
        <button
          type="button"
          className="rounded-sm p-1 lg:hidden"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
        </button>
        <Logo />
        <span className="hidden truncate text-label text-ink-muted sm:block">{hospital.name}</span>
        <span className="flex-1" />
        {userMenu}
      </header>

      <aside className="hidden border-r border-border bg-surface-sunken lg:block print:hidden">
        <div className="sticky top-[52px]">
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

      <main className="flex min-w-0 flex-col gap-4 p-4 sm:p-6 print:col-span-full print:p-0">{children}</main>
    </div>
  );
}
