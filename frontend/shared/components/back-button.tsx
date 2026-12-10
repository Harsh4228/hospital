"use client";

import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

// Goes to the previous page, or to `fallback` when this tab has no history.
// Hidden on the pages listed in `hideOn` (the first page of an area, where there is nowhere to go back to).
export function BackButton({ fallback = "/", hideOn = [], className = "" }: { fallback?: string; hideOn?: string[]; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  if (hideOn.includes(pathname)) return null;
  return (
    <button
      type="button"
      className={`flex items-center gap-1 rounded-sm px-2 py-1 text-ink-muted hover:bg-surface-sunken hover:text-ink print:hidden ${className}`}
      onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
    >
      <ArrowLeft size={20} aria-hidden />
      Back
    </button>
  );
}
