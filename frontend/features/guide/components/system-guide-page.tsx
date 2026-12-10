"use client";

import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Layers,
  Lock,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  Terminal,
  Users,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PublicSiteLayout, type SiteLink, usePublicHospital } from "@/features/settings";
import { buttonClass } from "@/shared/components/button";
import { applyTheme, useTheme } from "@/shared/lib/theme";
import {
  ALL_SCREENSHOTS,
  ARCHITECTURE_LAYERS,
  MODULE_CATEGORIES,
  MODULES,
  ROLES,
  SAFETY_CONTROLS,
  SYSTEM_PILLARS,
  THEME_SHOWCASE,
  WORKFLOWS,
  type ModuleCategory,
  type ScreenShotRef,
} from "../data/guide-content";
import { ScreenshotFrame, ScreenshotLightbox } from "./screenshot-frame";

const SITE_LINKS: SiteLink[] = [
  { href: "/#departments", label: "Departments" },
  { href: "/#visit", label: "Visit us" },
  { href: "/guide", label: "How it works", current: true },
];

type SectionTab = "overview" | "workflows" | "modules" | "gallery" | "roles" | "safety";

const SECTION_TABS: { id: SectionTab; label: string }[] = [
  { id: "overview", label: "Overview & architecture" },
  { id: "workflows", label: "End-to-end workflows" },
  { id: "modules", label: "All 39 modules" },
  { id: "gallery", label: "Screen gallery" },
  { id: "roles", label: "23 roles & access" },
  { id: "safety", label: "Safety, themes & screenshots" },
];

export function SystemGuidePage() {
  const hospital = usePublicHospital();
  const theme = useTheme();
  const [activeTab, setActiveTab] = useState<SectionTab>("overview");
  const [selectedCategory, setSelectedCategory] = useState<ModuleCategory | "All">("All");
  const [search, setSearch] = useState("");
  const [gallerySearch, setGallerySearch] = useState("");
  const [lightboxShots, setLightboxShots] = useState<ScreenShotRef[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const filteredGallery = useMemo(() => {
    const q = gallerySearch.trim().toLowerCase();
    if (!q) return ALL_SCREENSHOTS;
    return ALL_SCREENSHOTS.filter(
      (s) => s.caption.toLowerCase().includes(q) || s.route.toLowerCase().includes(q) || s.id.toLowerCase().includes(q),
    );
  }, [gallerySearch]);

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MODULES.filter((m) => {
      if (selectedCategory !== "All" && m.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.whoUsesIt.some((w) => w.toLowerCase().includes(q)) ||
        m.highlights.some((h) => h.toLowerCase().includes(q))
      );
    });
  }, [search, selectedCategory]);

  const openLightbox = (group: ScreenShotRef[], target: ScreenShotRef) => {
    const idx = group.findIndex((s) => s.id === target.id);
    setLightboxShots(group);
    setLightboxIndex(idx >= 0 ? idx : 0);
  };

  return (
    <PublicSiteLayout hospital={hospital.data} links={SITE_LINKS}>
      {/* Hero */}
      <section className="border-b border-border bg-ground py-12 sm:py-16">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-8">
          <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div className="flex flex-col gap-4">
              <div className="inline-flex w-fit items-center gap-2 rounded-pill border border-border bg-surface px-3 py-1 text-caption font-semibold tracking-[0.04em] text-primary uppercase">
                <BookOpen size={14} aria-hidden />
                Interactive system guide
              </div>
              <h1 className="font-serif text-[clamp(2rem,4vw,3.1rem)] leading-[1.12] font-semibold tracking-tight text-ink">
                One system for the whole hospital.
              </h1>
              <p className="max-w-2xl text-[17px] leading-7 text-ink-muted">
                Walk through every clinical, diagnostic, pharmacy, billing, accounting, HR and quality workflow directly from this page—with live routes and verified screen captures from the running app.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("workflows")}
                  className={buttonClass("primary")}
                >
                  <Workflow size={18} aria-hidden />
                  Explore workflows
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("modules")}
                  className={buttonClass("secondary")}
                >
                  <Layers size={18} aria-hidden />
                  Browse all 39 modules
                </button>
                <button
                  type="button"
                  onClick={() => applyTheme(theme === "dark" ? "light" : "dark")}
                  className={buttonClass("ghost")}
                >
                  {theme === "dark" ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
                  {theme === "dark" ? "Preview day theme" : "Preview night-shift theme"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {SYSTEM_PILLARS.map((stat) => (
                <div key={stat.label} className="rounded-md border border-border bg-surface p-4">
                  <div className="font-mono text-[28px] leading-none font-semibold text-primary">{stat.value}</div>
                  <div className="mt-2 text-label font-semibold text-ink">{stat.label}</div>
                  <p className="mt-1 text-caption leading-5 text-ink-muted">{stat.note}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Sticky section navigation */}
      <div className="sticky top-16 z-10 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1280px] gap-1 overflow-x-auto px-4 py-2 sm:px-8" role="tablist" aria-label="Guide sections">
          {SECTION_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 rounded-sm px-3.5 py-2 text-[14px] font-medium transition-colors ${
                  active ? "bg-primary-soft text-primary" : "text-ink-muted hover:bg-surface-sunken hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main section body */}
      <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-8 sm:py-12">
        {activeTab === "overview" && (
          <div className="flex flex-col gap-12">
            {/* Key visual showcase */}
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="flex flex-col justify-center gap-4">
                <h2 className="text-[24px] leading-tight font-semibold text-ink">
                  Built around one shared patient record
                </h2>
                <p className="text-[15.5px] leading-7 text-ink-muted">
                  From the public website and front-desk registration to OPD consultations, emergency triage, wards, ICU, OT, CSSD, laboratory, radiology, blood bank, pharmacy, billing, insurance and double-entry accounts—every department updates the same patient record in real time.
                </p>
                <ul className="flex flex-col gap-2.5 text-[15px] text-ink">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 size={18} aria-hidden className="mt-1 shrink-0 text-primary" />
                    <span>
                      <strong>Zero re-typing:</strong> OPD orders automatically generate lab and imaging worklists; ward indents and bed tariffs flow straight into the IPD running bill.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 size={18} aria-hidden className="mt-1 shrink-0 text-primary" />
                    <span>
                      <strong>Clinical safety by default:</strong> Sticky allergy banner on every patient screen, dual-person verification in lab/radiology, FEFO stock and cross-match gates in blood bank.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 size={18} aria-hidden className="mt-1 shrink-0 text-primary" />
                    <span>
                      <strong>Role-scoped workspace:</strong> Each of the 23 default roles sees only the sidebar groups and actions permitted for their job.
                    </span>
                  </li>
                </ul>
                <div className="flex flex-wrap gap-3 pt-2">
                  <Link href="/dashboard" className={buttonClass("primary")}>
                    Open staff home <ArrowRight size={16} aria-hidden />
                  </Link>
                  <Link href="/" className={buttonClass("secondary")}>
                    View public site
                  </Link>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <ScreenshotFrame
                  priority
                  shot={{ id: "01-dashboard", caption: "Staff home hub with live counts & module directory", route: "/dashboard" }}
                  onZoom={(s) =>
                    openLightbox(
                      [
                        { id: "01-dashboard", caption: "Staff home hub with live counts & module directory", route: "/dashboard" },
                        { id: "00-public-home", caption: "Hospital public website", route: "/" },
                        { id: "02b-patient-record", caption: "Unified patient record & sticky allergy banner", route: "/patients/[id]" },
                        { id: "19-beds", caption: "Live ward & bed board", route: "/beds" },
                      ],
                      s,
                    )
                  }
                />
                <ScreenshotFrame
                  priority
                  shot={{ id: "00-public-home", caption: "Hospital public website driven by profile settings", route: "/" }}
                  onZoom={(s) =>
                    openLightbox(
                      [
                        { id: "01-dashboard", caption: "Staff home hub with live counts & module directory", route: "/dashboard" },
                        { id: "00-public-home", caption: "Hospital public website", route: "/" },
                        { id: "02b-patient-record", caption: "Unified patient record & sticky allergy banner", route: "/patients/[id]" },
                        { id: "19-beds", caption: "Live ward & bed board", route: "/beds" },
                      ],
                      s,
                    )
                  }
                />
                <ScreenshotFrame
                  shot={{ id: "02b-patient-record", caption: "Unified patient record & sticky allergy banner", route: "/patients/[id]" }}
                  onZoom={(s) =>
                    openLightbox(
                      [
                        { id: "01-dashboard", caption: "Staff home hub with live counts & module directory", route: "/dashboard" },
                        { id: "00-public-home", caption: "Hospital public website", route: "/" },
                        { id: "02b-patient-record", caption: "Unified patient record & sticky allergy banner", route: "/patients/[id]" },
                        { id: "19-beds", caption: "Live ward & bed board", route: "/beds" },
                      ],
                      s,
                    )
                  }
                />
                <ScreenshotFrame
                  shot={{ id: "19-beds", caption: "Live ward & bed board", route: "/beds" }}
                  onZoom={(s) =>
                    openLightbox(
                      [
                        { id: "01-dashboard", caption: "Staff home hub with live counts & module directory", route: "/dashboard" },
                        { id: "00-public-home", caption: "Hospital public website", route: "/" },
                        { id: "02b-patient-record", caption: "Unified patient record & sticky allergy banner", route: "/patients/[id]" },
                        { id: "19-beds", caption: "Live ward & bed board", route: "/beds" },
                      ],
                      s,
                    )
                  }
                />
              </div>
            </div>

            {/* Architecture stack */}
            <div className="flex flex-col gap-4 border-t border-border pt-10">
              <div>
                <h2 className="text-[22px] font-semibold text-ink">Technical architecture at a glance</h2>
                <p className="mt-1 text-[15px] text-ink-muted">
                  A clean modular monolith with strict API contract boundaries, per-module PostgreSQL schemas and zero shared runtime coupling.
                </p>
              </div>
              {/* Crisp inline vector SVG architecture diagram */}
              <div className="overflow-x-auto rounded-md border border-border bg-surface p-4">
                <svg viewBox="0 0 960 190" className="h-auto min-w-[680px] w-full text-ink" role="img" aria-label="Hospital system request flow from Next.js web app through Express API to PostgreSQL per-module schemas">
                  <defs>
                    <marker id="guide-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M0 1 L8 5 L0 9 z" fill="currentColor" className="text-primary" />
                    </marker>
                  </defs>
                  {[
                    { x: 16, title: "Next.js 16 App", sub: "features/* + TanStack Query", tag: ":3100" },
                    { x: 256, title: "Same-Origin Proxy", sub: "/api/* rewrite (httpOnly JWT)", tag: "next.config" },
                    { x: 496, title: "Express 5 API", sub: "Zod -> Service -> Domain Events", tag: ":4100" },
                    { x: 736, title: "PostgreSQL + Prisma 7", sub: "39 module schemas + audit_log", tag: "hospital_app" },
                  ].map((box, idx) => (
                    <g key={box.title} transform={`translate(${box.x}, 24)`}>
                      <rect width="208" height="128" rx="8" className="fill-ground stroke-border" strokeWidth="1.5" />
                      <rect x="12" y="14" width="84" height="22" rx="11" className="fill-primary-soft" />
                      <text x="54" y="29" textAnchor="middle" className="fill-primary font-mono text-[11px] font-semibold">
                        {box.tag}
                      </text>
                      <text x="14" y="64" className="fill-ink text-[15px] font-semibold">
                        {box.title}
                      </text>
                      <text x="14" y="88" className="fill-ink-muted text-[12px]">
                        {box.sub}
                      </text>
                      <text x="14" y="112" className="fill-primary font-mono text-[11px]">
                        {idx === 0 ? "Day & Night themes" : idx === 1 ? "No CORS token leak" : idx === 2 ? "OpenAPI 3.x guard" : "Append-only audit"}
                      </text>
                    </g>
                  ))}
                  {[228, 468, 708].map((x) => (
                    <line key={x} x1={x} y1="88" x2={x + 24} y2="88" stroke="currentColor" strokeWidth="2" className="text-primary" markerEnd="url(#guide-arrow)" />
                  ))}
                  <text x="480" y="176" textAnchor="middle" className="fill-ink-muted font-mono text-[11.5px]">
                    Contract-first: backend/openapi.yaml -&gt; frontend/shared/api/openapi.d.ts (no shared runtime code)
                  </text>
                </svg>
              </div>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {ARCHITECTURE_LAYERS.map((layer, idx) => (
                  <div key={layer.name} className="rounded-md border border-border bg-surface p-5">
                    <div className="font-mono text-caption font-semibold text-primary">0{idx + 1}</div>
                    <h3 className="mt-1 text-[16px] font-semibold text-ink">{layer.name}</h3>
                    <p className="mt-2 text-[14px] leading-6 text-ink-muted">{layer.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "workflows" && (
          <div className="flex flex-col gap-10">
            <div>
              <h2 className="text-[24px] font-semibold text-ink">End-to-end hospital workflows</h2>
              <p className="mt-1 max-w-3xl text-[15.5px] text-ink-muted">
                Follow each operational journey step by step. Click any screen link to open the live page, or zoom into any captured screenshot.
              </p>
            </div>

            {WORKFLOWS.map((flow) => (
              <section key={flow.id} className="rounded-md border border-border bg-surface p-5 sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <span className="inline-block rounded-pill bg-primary-soft px-2.5 py-0.5 text-caption font-semibold text-primary">
                      {flow.badge}
                    </span>
                    <h3 className="mt-2 text-[20px] font-semibold text-ink">{flow.title}</h3>
                    <p className="mt-1 text-[15px] text-ink-muted">{flow.subtitle}</p>
                  </div>
                </div>

                <ol className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {flow.steps.map((step, index) => (
                    <li key={step.title} className="flex flex-col justify-between rounded-md border border-border bg-ground p-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="grid size-6 place-items-center rounded-pill bg-primary text-caption font-semibold text-on-primary">
                            {index + 1}
                          </span>
                          <span className="text-caption font-medium text-ink-muted">{step.actor}</span>
                        </div>
                        <h4 className="mt-3 text-[15px] font-semibold text-ink">{step.title}</h4>
                        <p className="mt-1.5 text-[13.5px] leading-6 text-ink-muted">{step.detail}</p>
                      </div>
                      <Link
                        href={step.href}
                        className="mt-3 inline-flex items-center gap-1 text-caption font-semibold text-primary hover:underline"
                      >
                        {step.screenLabel}
                        <ExternalLink size={12} aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ol>

                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {flow.screenshots.map((shot) => (
                    <ScreenshotFrame
                      key={shot.id}
                      shot={shot}
                      onZoom={(s) => openLightbox(flow.screenshots, s)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {activeTab === "modules" && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <h2 className="text-[24px] font-semibold text-ink">All modules ({MODULES.length} documented areas)</h2>
                <p className="mt-1 text-[15px] text-ink-muted">
                  Filter by clinical or operational area, or search by module name, role, or rule.
                </p>
              </div>
              <div className="relative w-full md:w-80">
                <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search module, e.g. pharmacy, GST, OT…"
                  aria-label="Search modules"
                  className="w-full rounded-sm border border-border bg-surface py-2 pr-3 pl-9 text-[14px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedCategory("All")}
                className={`rounded-pill border px-3 py-1 text-caption font-medium transition-colors ${
                  selectedCategory === "All"
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                All ({MODULES.length})
              </button>
              {MODULE_CATEGORIES.map((cat) => {
                const count = MODULES.filter((m) => m.category === cat).length;
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-pill border px-3 py-1 text-caption font-medium transition-colors ${
                      active
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface text-ink-muted hover:text-ink"
                    }`}
                  >
                    {cat} ({count})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-6">
              {filteredModules.map((mod) => (
                <article key={mod.slug} className="rounded-md border border-border bg-surface p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-pill bg-primary-soft px-2.5 py-0.5 text-caption font-semibold text-primary">
                          {mod.category}
                        </span>
                        <span className="font-mono text-caption text-ink-muted">module: {mod.slug}</span>
                      </div>
                      <h3 className="mt-2 text-[20px] font-semibold text-ink">{mod.name}</h3>
                      <p className="mt-1 max-w-3xl text-[15px] text-ink-muted">{mod.summary}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {mod.routes.map((r) => (
                        <Link
                          key={r.href}
                          href={r.href}
                          className="inline-flex items-center gap-1 rounded-sm border border-border bg-ground px-2.5 py-1 text-caption font-medium text-primary hover:border-primary"
                        >
                          {r.label}
                          <ExternalLink size={12} aria-hidden />
                        </Link>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_1.1fr]">
                    <div className="flex flex-col justify-between gap-4">
                      <div>
                        <div className="text-caption font-semibold tracking-[0.04em] text-ink-muted uppercase">Key capabilities</div>
                        <ul className="mt-2 flex flex-col gap-1.5 text-[14px] text-ink">
                          {mod.highlights.map((item) => (
                            <li key={item} className="flex items-start gap-2">
                              <CheckCircle2 size={15} aria-hidden className="mt-1 shrink-0 text-primary" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="flex flex-col gap-2 rounded-sm border border-border bg-ground p-3">
                        <div className="flex items-center gap-1.5 text-caption font-semibold text-ink">
                          <ShieldCheck size={14} aria-hidden className="text-primary" />
                          Safety & integrity rule
                        </div>
                        <p className="text-[13.5px] leading-5 text-ink-muted">{mod.safetyRule}</p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-caption text-ink-muted">
                          <Users size={13} aria-hidden />
                          <span>Used by:</span>
                          {mod.whoUsesIt.map((role) => (
                            <span key={role} className="rounded-sm bg-surface px-1.5 py-0.5 font-medium text-ink">
                              {role}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className={`grid gap-3 ${mod.screenshots.length > 1 ? "sm:grid-cols-2" : ""}`}>
                      {mod.screenshots.map((shot) => (
                        <ScreenshotFrame
                          key={shot.id}
                          shot={shot}
                          onZoom={(s) => openLightbox(mod.screenshots, s)}
                        />
                      ))}
                    </div>
                  </div>
                </article>
              ))}

              {filteredModules.length === 0 && (
                <div className="rounded-md border border-border bg-surface p-8 text-center text-ink-muted">
                  No modules matched &ldquo;{search}&rdquo;. Try another keyword or clear the filter.
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "gallery" && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <h2 className="text-[24px] font-semibold text-ink">Screen gallery ({ALL_SCREENSHOTS.length} documented screens)</h2>
                <p className="mt-1 text-[15px] text-ink-muted">
                  Every captured WebP screen across public, clinical, diagnostic, pharmacy, billing, HR and admin flows. Click any frame to zoom or open the live route.
                </p>
              </div>
              <div className="relative w-full md:w-80">
                <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  value={gallerySearch}
                  onChange={(e) => setGallerySearch(e.target.value)}
                  placeholder="Filter by screen, e.g. /ipd, billing…"
                  aria-label="Filter screen gallery"
                  className="w-full rounded-sm border border-border bg-surface py-2 pr-3 pl-9 text-[14px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredGallery.map((shot) => (
                <ScreenshotFrame
                  key={shot.id}
                  shot={shot}
                  onZoom={(s) => openLightbox(filteredGallery, s)}
                />
              ))}
            </div>

            {filteredGallery.length === 0 && (
              <div className="rounded-md border border-border bg-surface p-8 text-center text-ink-muted">
                No screens matched &ldquo;{gallerySearch}&rdquo;.
              </div>
            )}
          </div>
        )}

        {activeTab === "roles" && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-[24px] font-semibold text-ink">23 default roles & least-privilege access</h2>
                <p className="mt-1 max-w-3xl text-[15px] text-ink-muted">
                  Every API route checks explicit permissions, and the sidebar hides modules a role cannot open. Staff members can hold multiple roles and receive the union of their permissions.
                </p>
              </div>
              <Link href="/settings/roles" className={buttonClass("secondary")}>
                Open roles matrix <ExternalLink size={15} aria-hidden />
              </Link>
            </div>

            <div className="overflow-x-auto rounded-md border border-border bg-surface">
              <table className="w-full border-collapse text-left text-[14px]">
                <thead className="border-b border-border bg-ground text-caption font-semibold text-ink-muted uppercase">
                  <tr>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Key</th>
                    <th className="px-4 py-3">Responsibilities</th>
                    <th className="px-4 py-3">Primary workspace areas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {ROLES.map((role) => (
                    <tr key={role.key} className="hover:bg-ground/60">
                      <td className="px-4 py-3 font-semibold text-ink">{role.name}</td>
                      <td className="px-4 py-3 font-mono text-caption text-ink-muted">{role.key}</td>
                      <td className="px-4 py-3 text-ink-muted">{role.summary}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {role.sidebarAreas.map((area) => (
                            <span key={area} className="rounded-pill bg-primary-soft px-2 py-0.5 text-caption font-medium text-primary">
                              {area}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "safety" && (
          <div className="flex flex-col gap-10">
            <div>
              <h2 className="text-[24px] font-semibold text-ink">Safety guardrails, themes & screenshot automation</h2>
              <p className="mt-1 max-w-3xl text-[15px] text-ink-muted">
                Clinical, financial and security invariants enforced at the API and database layers—plus built-in Night-shift mode and Playwright documentation capture.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {SAFETY_CONTROLS.map((ctrl) => (
                <div key={ctrl.title} className="rounded-md border border-border bg-surface p-5">
                  <div className="flex items-center gap-2 text-[16px] font-semibold text-ink">
                    <Lock size={17} aria-hidden className="text-primary" />
                    {ctrl.title}
                  </div>
                  <p className="mt-2 text-[14px] leading-6 text-ink-muted">{ctrl.detail}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-4 border-t border-border pt-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-[20px] font-semibold text-ink">Day & Night-shift theme showcase</h3>
                  <p className="text-[14.5px] text-ink-muted">
                    Every screen uses semantic CSS design tokens so nurses and night-duty doctors can switch themes seamlessly.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => applyTheme(theme === "dark" ? "light" : "dark")}
                  className={buttonClass("secondary")}
                >
                  {theme === "dark" ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
                  Switch page to {theme === "dark" ? "day" : "night-shift"}
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {THEME_SHOWCASE.map((shot) => (
                  <ScreenshotFrame
                    key={shot.id}
                    shot={shot}
                    onZoom={(s) => openLightbox(THEME_SHOWCASE, s)}
                  />
                ))}
              </div>
            </div>

            <div className="rounded-md border border-border bg-surface p-5 sm:p-6">
              <div className="flex items-center gap-2 text-[17px] font-semibold text-ink">
                <Terminal size={18} aria-hidden className="text-primary" />
                Refreshing screenshots with Playwright
              </div>
              <p className="mt-2 text-[14.5px] leading-6 text-ink-muted">
                The Playwright runner in <code className="rounded-sm bg-ground px-1.5 py-0.5 font-mono">frontend/scripts/screenshots.mjs</code> logs into the running app, waits for every API call, font, image, skeleton and <code className="font-mono">HealingLoader</code> to finish, and writes compressed WebP captures into <code className="font-mono">frontend/public/docs/screenshots/</code> for fast loading.
              </p>
              <pre className="mt-3 overflow-x-auto rounded-sm border border-border bg-ground p-3 font-mono text-[13px] text-ink">
{`cd frontend
npm run screenshots                       # capture all screens after details load
npm run screenshots -- --theme=both       # capture light + night-shift screenshots
npm run screenshots -- --only=01,18b,53b  # capture specific screens`}
              </pre>
            </div>
          </div>
        )}
      </div>

      <ScreenshotLightbox
        shots={lightboxShots}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={(idx) => setLightboxIndex(idx)}
      />
    </PublicSiteLayout>
  );
}
