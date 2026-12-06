"use client";

import { LogIn, Phone } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass } from "@/shared/components/button";
import { EASE_OUT } from "@/shared/lib/motion";

// The frame shared by the public website's pages (home, guide): sticky header with the hospital's
// logo and site links, then the page, then a footer. Open to everyone (see proxy.ts).

export const telHref = (phone: string) => `tel:${/^[6-9]\d{9}$/.test(phone) ? `+91${phone}` : phone}`;

// The hospital's uploaded logo when it has one; otherwise the plain cross mark.
export function Logo({ name, logoUrl }: { name: string; logoUrl?: string | null }) {
  if (logoUrl) {
    return (
      <span className="flex items-center gap-2 font-semibold text-primary">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoUrl} alt="" className="h-9 max-w-[140px] shrink-0 object-contain" />
        <span className="truncate text-[17px]">{name}</span>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 font-semibold text-primary">
      <span aria-hidden className="relative size-7 shrink-0 rounded-sm bg-primary motion-safe:animate-[heartbeat_1.6s_ease-in-out_infinite]">
        <span className="absolute top-[6px] left-[11.5px] h-4 w-[5px] bg-on-primary" />
        <span className="absolute top-[11.5px] left-[6px] h-[5px] w-4 bg-on-primary" />
      </span>
      <span className="truncate text-[17px]">{name}</span>
    </span>
  );
}

// A section that rises into view the first time it scrolls into the screen.
export function Reveal({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <motion.section
      id={id}
      className={className}
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.7, ease: EASE_OUT }}
    >
      {children}
    </motion.section>
  );
}

export type SiteLink = { href: string; label: string; current?: boolean };

export function PublicSiteLayout({
  hospital,
  links,
  banner,
  children,
}: {
  hospital?: { name: string; phone: string; logoUrl?: string | null };
  links: SiteLink[];
  banner?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-col bg-surface text-[17px] leading-7">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/80 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-6 px-4 sm:px-8">
          <Link href="/" className="min-w-0">
            <Logo name={hospital?.name ?? "Hospital"} logoUrl={hospital?.logoUrl} />
          </Link>
          <nav aria-label="Site" className="hidden gap-6 text-[15px] md:flex">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={l.current ? "page" : undefined}
                className={l.current ? "font-semibold text-primary" : "text-ink hover:text-primary"}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <span className="flex-1" />
          <Link href="/login" className={buttonClass("ghost")}>
            <LogIn size={18} aria-hidden /> Staff login
          </Link>
          {hospital && (
            <a href={telHref(hospital.phone)} className={`${buttonClass("primary")} hidden sm:inline-flex`}>
              <Phone size={18} aria-hidden /> Call us
            </a>
          )}
        </div>
      </header>

      {banner}

      <main className="flex-1">{children}</main>

      <footer className="border-t border-border bg-ground">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-[15px] text-ink-muted sm:px-8">
          <span>{hospital?.name ?? "Hospital"}</span>
          <span className="flex gap-5">
            <Link href="/guide" className="text-primary hover:underline">
              How the system works
            </Link>
            <Link href="/login" className="text-primary hover:underline">
              Staff login
            </Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
