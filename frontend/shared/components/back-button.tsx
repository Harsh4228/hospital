"use client";

import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

// Goes to the previous page, or to `fallback` when this tab has no history.
export function BackButton({ fallback = "/", className = "" }: { fallback?: string; className?: string }) {
  const router = useRouter();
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

// For layouts: hidden on the first page of an area, where there is nowhere to go back to.
export function BackButtonExceptOn({ paths, ...props }: { paths: string[]; fallback?: string; className?: string }) {
  const pathname = usePathname();
  return paths.includes(pathname) ? null : <BackButton {...props} />;
}
