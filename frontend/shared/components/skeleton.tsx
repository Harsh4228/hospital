import { HealingLoader } from "./healing-loader";

// Grey placeholders in the shape of what is loading, so the page does not jump when data
// arrives. The shapes are hidden from screen readers; the HealingLoader announces "Loading".
//
//   <Skeleton className="h-4 w-40" />   one bar, any size
//   <SkeletonList rows={4} />           lines of a list (activity, sessions, timeline)
//   <CardSkeleton rows={5} />           a titled card of label / value rows
//   <ContentSkeleton />                 cards with the loader, under a header already shown
//   <PageSkeleton />                    a whole detail page (variant="patient" on patient screens)
//   <PanelLoader label="Loading bills" />  a card, panel, tab or dialog body

export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`block animate-pulse rounded-sm bg-surface-sunken motion-reduce:animate-none ${className}`} />;
}

export function SkeletonList({ rows = 4, label = "Loading…" }: { rows?: number; label?: string }) {
  return (
    <div role="status" className="flex flex-col divide-y divide-border">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <Skeleton className="size-8 shrink-0 rounded-pill" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className={`h-4 ${i % 2 ? "w-1/2" : "w-2/3"}`} />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-hidden className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      <Skeleton className="h-6 w-40" />
      <div className="flex flex-col">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="grid grid-cols-[140px_1fr] gap-2 border-b border-border py-3 last:border-b-0">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-3/4 max-w-56" />
          </div>
        ))}
      </div>
    </div>
  );
}

// Loader rule: the HealingLoader never gets its own box. Pages float it, centred and transparent,
// over faint skeleton shapes; panels use PanelLoader, which takes the card or dialog colour.
// Two cards with the HealingLoader resting on top: the body of a page whose header is already on
// screen (hospital profile, roles).
export function ContentSkeleton() {
  return (
    <div className="relative min-h-80">
      <div className="grid gap-4 opacity-50 xl:grid-cols-2">
        <CardSkeleton rows={5} />
        <CardSkeleton rows={4} />
      </div>
      <div className="absolute inset-0 grid place-items-center">
        <HealingLoader size="md" />
      </div>
    </div>
  );
}

// A detail page loading: the patient banner shape for patient screens, otherwise a title row,
// then two cards with the HealingLoader resting on top of them.
// `tabs` adds the tab bar's shape, for a page that has one under its header (the patient record).
export function PageSkeleton({ variant = "page", tabs = false }: { variant?: "page" | "patient"; tabs?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      {variant === "patient" ? (
        <div aria-hidden className="grid grid-cols-[auto_1fr] items-center gap-4 rounded-md border border-border bg-surface p-4">
          <Skeleton className="size-11 rounded-pill" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
        </div>
      ) : (
        <div aria-hidden className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64 max-w-full" />
          <Skeleton className="h-4 w-48" />
        </div>
      )}
      {tabs && (
        // The tab bar's shape, so the cards do not jump down when it arrives.
        <div aria-hidden className="flex gap-4 overflow-hidden border-b border-border px-3 py-2.5">
          {["w-16", "w-12", "w-20", "w-18", "w-24", "w-20"].map((w, i) => (
            <Skeleton key={i} className={`h-4 shrink-0 ${w}`} />
          ))}
        </div>
      )}
      <ContentSkeleton />
    </div>
  );
}

// A card, panel, tab or dialog body loading: the small HealingLoader, centred, with short words.
export function PanelLoader({ label }: { label: string }) {
  return (
    <div className="grid min-h-40 place-items-center py-6">
      <HealingLoader size="sm" label={label} />
    </div>
  );
}
