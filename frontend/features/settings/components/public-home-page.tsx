"use client";

import {
  ArrowRight,
  Building2,
  CalendarClock,
  HeartHandshake,
  LogIn,
  Mail,
  MapPin,
  Microscope,
  Navigation,
  Phone,
  Siren,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { HealingLoader } from "@/shared/components/healing-loader";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { formatPhone } from "@/shared/lib/format";
import { gsap, SplitText, useGSAP } from "@/shared/lib/gsap";
import { EASE_OUT, prefersReducedMotion, SPRING_SOFT } from "@/shared/lib/motion";
import { usePublicHospital } from "../hooks/use-settings";
import { DEPARTMENT_KIND_LABELS, type DepartmentKind, type PublicHospital } from "../types";

// The public website's front page (design system: PatientSite). Calm and spacious, larger type
// than the staff app, the serif face for headlines only. Everything on it comes from
// GET /public/hospital, so the hospital edits it in Settings > Hospital profile.

const KIND_ICONS: Record<DepartmentKind, LucideIcon> = {
  CLINICAL: Stethoscope,
  DIAGNOSTIC: Microscope,
  SUPPORT: HeartHandshake,
  ADMINISTRATIVE: Building2,
};

const telHref = (phone: string) => `tel:${/^[6-9]\d{9}$/.test(phone) ? `+91${phone}` : phone}`;

function mapsHref(h: PublicHospital) {
  const address = [h.name, h.addressLine1, h.addressLine2, h.city, h.state, h.postalCode].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

// The hospital's uploaded logo when it has one; otherwise the plain cross mark.
function Logo({ name, logoUrl }: { name: string; logoUrl?: string | null }) {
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
function Reveal({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) {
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

// The hero (GSAP): the headline rises word by word, crosses and rings drift in the background,
// an ECG line keeps drawing across the bottom, and the "I want to" tasks slide in.
function Hero({ hospital }: { hospital: PublicHospital }) {
  const scope = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const split = SplitText.create("[data-hero-headline]", { type: "words", mask: "words" });
      gsap
        .timeline({ defaults: { ease: "power3.out" } })
        .from(split.words, { yPercent: 120, rotate: 6, duration: 0.9, stagger: 0.07 })
        .from("[data-hero-fade]", { y: 20, opacity: 0, duration: 0.7, stagger: 0.1 }, 0.35)
        .from("[data-hero-task]", { x: 40, opacity: 0, duration: 0.6, stagger: 0.08, ease: "back.out(1.5)" }, 0.5);
      gsap.utils.toArray<SVGElement>("[data-float]").forEach((shape, i) => {
        gsap.to(shape, {
          x: gsap.utils.random(-30, 30),
          y: gsap.utils.random(-40, 40),
          rotation: gsap.utils.random(-45, 45),
          duration: gsap.utils.random(5, 9),
          delay: i * 0.2,
          ease: "sine.inOut",
          yoyo: true,
          repeat: -1,
        });
      });
      gsap.fromTo("[data-hero-ecg]", { strokeDashoffset: 100 }, { strokeDashoffset: -100, duration: 3.2, ease: "none", repeat: -1 });
    },
    { scope },
  );

  const tasks = [
    { href: telHref(hospital.phone), icon: CalendarClock, label: "Book or ask about an appointment", note: `Call ${formatPhone(hospital.phone)}` },
    { href: "#departments", icon: Stethoscope, label: "Find a department", note: `${hospital.departments.length || "Our"} departments` },
    { href: mapsHref(hospital), icon: Navigation, label: "Get directions", note: `${hospital.city}, ${hospital.state}`, external: true },
    { href: "/login", icon: LogIn, label: "Staff login", note: "Doctors, nurses and staff" },
  ];

  return (
    <section ref={scope} className="relative overflow-hidden bg-ground">
      {/* Background: drifting crosses and rings, kept faint and behind everything. */}
      <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full text-primary-soft" preserveAspectRatio="none">
        {[
          [8, 18, 46],
          [62, 12, 30],
          [88, 58, 54],
          [30, 78, 26],
          [74, 84, 36],
        ].map(([x, y, s], i) => (
          <svg key={i} x={`${x}%`} y={`${y}%`} width={s} height={s} viewBox="0 0 24 24" overflow="visible">
            {i % 2 ? (
              <circle data-float cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2.5" />
            ) : (
              <path data-float fill="currentColor" d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" />
            )}
          </svg>
        ))}
      </svg>
      <svg aria-hidden viewBox="0 0 400 40" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-6 h-10 w-full text-primary opacity-40">
        <path
          data-hero-ecg
          pathLength={100}
          d="M0 20h120l8-12 10 26 10-30 10 28 8-12h234"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          className="[stroke-dasharray:100]"
        />
      </svg>

      <div className="relative mx-auto grid max-w-[1280px] gap-10 px-4 py-12 sm:px-8 lg:grid-cols-[1.3fr_1fr] lg:py-20">
        <div className="flex flex-col justify-center gap-6">
          <span data-hero-fade className="inline-flex w-fit items-center gap-2 rounded-pill bg-primary-soft px-3 py-1 text-label font-semibold text-primary">
            <MapPin size={14} aria-hidden /> {hospital.city}, {hospital.state}
          </span>
          <h1 data-hero-headline className="max-w-[16ch] font-serif text-[40px] leading-[46px] font-medium tracking-[-0.01em] text-ink sm:text-[52px] sm:leading-[58px]">
            Care you can trust, close to home.
          </h1>
          <p data-hero-fade className="max-w-[44ch] text-[19px] leading-7 text-ink-muted">
            {hospital.name} brings doctors, nurses and everything your family needs for care under one roof.
          </p>
          <div data-hero-fade className="flex flex-wrap gap-3">
            <a href={telHref(hospital.phone)} className={`${buttonClass("primary")} min-h-12 px-5 text-[17px]`}>
              <Phone size={18} aria-hidden /> Call {formatPhone(hospital.phone)}
            </a>
            <a href="#departments" className={`${buttonClass("secondary")} min-h-12 px-5 text-[17px]`}>
              Find a department
            </a>
          </div>
        </div>

        <nav aria-label="I want to" className="flex flex-col gap-2 self-center">
          <h2 data-hero-fade className="text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase">
            I want to
          </h2>
          {tasks.map(({ href, icon: Icon, label, note, external }) => {
            const body = (
              <>
                <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
                  <Icon size={22} strokeWidth={1.75} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[17px] font-semibold text-ink group-hover:text-primary">{label}</span>
                  <span className="text-label text-ink-muted">{note}</span>
                </span>
                <ArrowRight size={20} aria-hidden className="shrink-0 text-primary transition-transform group-hover:translate-x-1" />
              </>
            );
            const className = "group flex items-center gap-4 rounded-md border border-border bg-surface p-4 transition-[border-color,box-shadow] hover:border-primary hover:shadow-overlay";
            return (
              // GSAP slides the outer element in; Framer Motion lifts the inner one on hover. One
              // transform each, so the two libraries never fight over the same element.
              <div key={label} data-hero-task>
              <motion.div whileHover={{ y: -3, transition: SPRING_SOFT }} whileTap={{ scale: 0.98 }}>
                {href.startsWith("/") ? (
                  <Link href={href} className={className}>
                    {body}
                  </Link>
                ) : (
                  <a href={href} className={className} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                    {body}
                  </a>
                )}
              </motion.div>
              </div>
            );
          })}
        </nav>
      </div>
    </section>
  );
}

function Departments({ hospital }: { hospital: PublicHospital }) {
  return (
    <Reveal id="departments" className="mx-auto w-full max-w-[1280px] scroll-mt-20 px-4 py-12 sm:px-8 lg:py-16">
      <h2 className="font-serif text-[32px] leading-10 font-medium text-ink">Departments</h2>
      <p className="mt-2 max-w-[60ch] text-[17px] text-ink-muted">Specialist teams working together, so you are seen by the right people.</p>
      {hospital.departments.length === 0 ? (
        <p className="mt-6 text-[17px] text-ink-muted">Our departments will be listed here soon. Call us to find the right team.</p>
      ) : (
        <motion.ul
          className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          initial="hidden"
          whileInView="shown"
          viewport={{ once: true, amount: 0.1 }}
          variants={{ shown: { transition: { staggerChildren: 0.06 } } }}
        >
          {hospital.departments.map((d) => {
            const Icon = KIND_ICONS[d.kind];
            return (
              <motion.li
                key={d.name}
                variants={{ hidden: { opacity: 0, y: 24, scale: 0.97 }, shown: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.5, ease: EASE_OUT } } }}
                whileHover={{ y: -4, transition: SPRING_SOFT }}
                className="flex items-center gap-4 rounded-md border border-border bg-surface p-5 transition-[border-color,box-shadow] hover:border-primary hover:shadow-overlay"
              >
                <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-pill bg-primary-soft text-primary">
                  <Icon size={24} strokeWidth={1.75} />
                </span>
                <span className="flex flex-col">
                  <span className="text-[17px] font-semibold text-ink">{d.name}</span>
                  <span className="text-label text-ink-muted">{DEPARTMENT_KIND_LABELS[d.kind]}</span>
                </span>
              </motion.li>
            );
          })}
        </motion.ul>
      )}
    </Reveal>
  );
}

function Visit({ hospital }: { hospital: PublicHospital }) {
  const address = [hospital.addressLine1, hospital.addressLine2, `${hospital.city}, ${hospital.state} ${hospital.postalCode}`].filter(Boolean);
  return (
    <Reveal id="visit" className="border-t border-border bg-surface">
      <div className="mx-auto grid w-full max-w-[1280px] scroll-mt-20 gap-8 px-4 py-12 sm:px-8 lg:grid-cols-2 lg:py-16">
        <div className="flex flex-col gap-3">
          <h2 className="font-serif text-[32px] leading-10 font-medium text-ink">Visit us</h2>
          <address className="text-[17px] leading-7 not-italic text-ink">
            <strong className="block">{hospital.name}</strong>
            {address.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </address>
          <a href={mapsHref(hospital)} target="_blank" rel="noopener noreferrer" className={`${buttonClass("secondary")} w-fit`}>
            <Navigation size={18} aria-hidden /> Get directions
          </a>
        </div>
        <dl className="grid content-start gap-4 text-[17px]">
          <div className="flex items-center gap-3">
            <dt className="sr-only">Phone</dt>
            <Phone size={20} aria-hidden className="text-primary" />
            <dd>
              <a href={telHref(hospital.phone)} className="font-mono font-semibold text-primary hover:underline">
                {formatPhone(hospital.phone)}
              </a>
            </dd>
          </div>
          {hospital.email && (
            <div className="flex items-center gap-3">
              <dt className="sr-only">Email</dt>
              <Mail size={20} aria-hidden className="text-primary" />
              <dd>{hospital.email}</dd>
            </div>
          )}
          {hospital.website && (
            <div className="flex items-center gap-3">
              <dt className="sr-only">Website</dt>
              <Building2 size={20} aria-hidden className="text-primary" />
              <dd>{hospital.website}</dd>
            </div>
          )}
        </dl>
      </div>
    </Reveal>
  );
}

export function PublicHomePage() {
  const hospital = usePublicHospital();
  const showLoading = useMinimumLoading(hospital.isPending);
  const h = hospital.data;

  return (
    <div className="flex min-h-full flex-col bg-surface text-[17px] leading-7">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/80 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-6 px-4 sm:px-8">
          <Link href="/" className="min-w-0">
            <Logo name={h?.name ?? "Hospital"} logoUrl={h?.logoUrl} />
          </Link>
          <nav aria-label="Site" className="hidden gap-6 text-[15px] md:flex">
            <a href="#departments" className="text-ink hover:text-primary">
              Departments
            </a>
            <a href="#visit" className="text-ink hover:text-primary">
              Visit us
            </a>
          </nav>
          <span className="flex-1" />
          <Link href="/login" className={buttonClass("ghost")}>
            <LogIn size={18} aria-hidden /> Staff login
          </Link>
          {h && (
            <a href={telHref(h.phone)} className={`${buttonClass("primary")} hidden sm:inline-flex`}>
              <Phone size={18} aria-hidden /> Call us
            </a>
          )}
        </div>
      </header>

      {h && (
        <div className="bg-warning-soft">
          <p className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-2 px-4 py-3 text-[15px] text-ink sm:px-8">
            <span className="relative flex size-2.5" aria-hidden>
              <span className="absolute inline-flex size-full rounded-full bg-warning opacity-60 motion-safe:animate-ping" />
              <span className="relative inline-flex size-2.5 rounded-full bg-warning" />
            </span>
            <Siren size={18} aria-hidden className="text-warning" />
            <strong className="text-warning">Emergency?</strong> Call{" "}
            <a href={telHref(h.phone)} className="font-mono font-semibold text-ink underline underline-offset-2">
              {formatPhone(h.phone)}
            </a>{" "}
            and tell us where you are.
          </p>
        </div>
      )}

      <main className="flex-1">
        {showLoading || hospital.isPending ? (
          <div className="grid min-h-[60vh] place-items-center bg-ground">
            <HealingLoader size="lg" label="Opening the hospital doors…" />
          </div>
        ) : hospital.isError || !h ? (
          <div className="mx-auto max-w-[1280px] px-4 py-16 sm:px-8">
            <Alert tone="warning" title="Hospital details are not available right now">
              Please call the hospital, or try again in a few minutes. Staff can still log in.
            </Alert>
          </div>
        ) : (
          <>
            <Hero hospital={h} />
            <Departments hospital={h} />
            <Visit hospital={h} />
          </>
        )}
      </main>

      <footer className="border-t border-border bg-ground">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-[15px] text-ink-muted sm:px-8">
          <span>{h?.name ?? "Hospital"}</span>
          <Link href="/login" className="text-primary hover:underline">
            Staff login
          </Link>
        </div>
      </footer>
    </div>
  );
}
