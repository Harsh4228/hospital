"use client";

import { ChevronLeft, ChevronRight, ExternalLink, ImageOff, Maximize2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ScreenShotRef } from "../data/guide-content";

// Resolves /docs/screenshots/<id>.webp first (small, fast-loading), falling back to .png if present.
function ScreenshotImage({
  id,
  alt,
  className,
  priority = false,
  onAllFailed,
}: {
  id: string;
  alt: string;
  className: string;
  priority?: boolean;
  onAllFailed?: () => void;
}) {
  const [ext, setExt] = useState<"webp" | "png" | "none">("webp");
  if (ext === "none") return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={`${id}.${ext}`}
      src={`/docs/screenshots/${id}.${ext}`}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      onError={() => {
        if (ext === "webp") {
          setExt("png");
        } else {
          setExt("none");
          onAllFailed?.();
        }
      }}
      className={className}
    />
  );
}

// Renders a captured Playwright screenshot with click-to-zoom and a clean placeholder if not yet captured.
export function ScreenshotFrame({
  shot,
  onZoom,
  priority = false,
}: {
  shot: ScreenShotRef;
  onZoom?: (shot: ScreenShotRef) => void;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="group flex flex-col overflow-hidden rounded-md border border-border bg-surface-sunken">
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-ground">
        {failed ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
            <ImageOff size={22} aria-hidden className="text-ink-muted" />
            <p className="text-label font-medium text-ink">{shot.caption}</p>
            <p className="font-mono text-caption text-ink-muted">{shot.route}</p>
            <p className="text-caption text-ink-muted">
              Run <code className="rounded-sm bg-surface px-1.5 py-0.5 font-mono">npm run screenshots</code> in <code className="font-mono">frontend/</code> to capture
            </p>
          </div>
        ) : (
          <>
            <ScreenshotImage
              key={shot.id}
              id={shot.id}
              alt={shot.caption}
              priority={priority}
              onAllFailed={() => setFailed(true)}
              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.01]"
            />
            {onZoom && (
              <button
                type="button"
                onClick={() => onZoom(shot)}
                aria-label={`Inspect ${shot.caption}`}
                className="absolute right-2 bottom-2 inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface/95 px-2.5 py-1 text-caption font-medium text-ink shadow-overlay backdrop-blur-sm transition-colors hover:border-primary hover:text-primary"
              >
                <Maximize2 size={14} aria-hidden />
                Zoom
              </button>
            )}
          </>
        )}
      </div>
      <figcaption className="flex items-center justify-between gap-2 border-t border-border bg-surface px-3 py-2">
        <span className="min-w-0 truncate text-caption font-medium text-ink">{shot.caption}</span>
        {!shot.route.includes("[") ? (
          <Link
            href={shot.route}
            className="inline-flex shrink-0 items-center gap-1 font-mono text-caption text-primary hover:underline"
            title={`Open live screen ${shot.route}`}
          >
            {shot.route}
            <ExternalLink size={12} aria-hidden />
          </Link>
        ) : (
          <span className="shrink-0 font-mono text-caption text-ink-muted">{shot.route}</span>
        )}
      </figcaption>
    </figure>
  );
}

// Full-width native <dialog> lightbox for presenting captured screens during walkthroughs.
export function ScreenshotLightbox({
  shots,
  activeIndex,
  onClose,
  onChangeIndex,
}: {
  shots: ScreenShotRef[];
  activeIndex: number | null;
  onClose: () => void;
  onChangeIndex: (index: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = activeIndex !== null && activeIndex >= 0 && activeIndex < shots.length;
  const current = open ? shots[activeIndex] : null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open || activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && activeIndex > 0) onChangeIndex(activeIndex - 1);
      if (e.key === "ArrowRight" && activeIndex < shots.length - 1) onChangeIndex(activeIndex + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, activeIndex, shots.length, onChangeIndex]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label={current ? current.caption : "Screenshot preview"}
      className="m-auto w-[min(1180px,calc(100vw-24px))] rounded-md border border-border bg-surface p-0 text-ink shadow-overlay backdrop:bg-ink/60"
    >
      {current && activeIndex !== null && (
        <div className="flex max-h-[calc(100vh-32px)] flex-col">
          <header className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{current.caption}</p>
              <p className="font-mono text-caption text-ink-muted">
                {current.route} · {activeIndex + 1} of {shots.length}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {!current.route.includes("[") && (
                <Link
                  href={current.route}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-border px-2.5 py-1.5 text-label font-medium text-primary hover:bg-primary-soft"
                >
                  Open screen
                  <ExternalLink size={14} aria-hidden />
                </Link>
              )}
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => onChangeIndex(activeIndex - 1)}
                aria-label="Previous screenshot"
                className="rounded-sm border border-border p-1.5 text-ink hover:bg-surface-sunken disabled:opacity-40"
              >
                <ChevronLeft size={18} aria-hidden />
              </button>
              <button
                type="button"
                disabled={activeIndex >= shots.length - 1}
                onClick={() => onChangeIndex(activeIndex + 1)}
                aria-label="Next screenshot"
                className="rounded-sm border border-border p-1.5 text-ink hover:bg-surface-sunken disabled:opacity-40"
              >
                <ChevronRight size={18} aria-hidden />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close preview"
                className="rounded-sm p-1.5 text-ink-muted hover:bg-surface-sunken"
              >
                <X size={20} aria-hidden />
              </button>
            </div>
          </header>
          <div className="overflow-auto bg-ground p-3 sm:p-5">
            <ScreenshotImage
              key={current.id}
              id={current.id}
              alt={current.caption}
              priority
              className="mx-auto max-h-[75vh] w-auto rounded-sm border border-border bg-surface object-contain"
            />
          </div>
        </div>
      )}
    </dialog>
  );
}
