"use client";

import { useEffect, useState } from "react";

// How long a loader stays on screen at the least, once it has appeared, so it never flashes.
// The large loader when the app opens plays longer (one heartbeat of its story); loaders inside a
// page are short, because they follow the app's own loader and staff wait through both. Data that
// is already loaded and cached never shows a loader at all.
export const LOADER_MIN_MS = 1500;
export const IN_PAGE_LOADER_MIN_MS = 500;

// useMinimumLoading: true while `loading` is true, and also until `ms` has passed since
// the component first showed its loader, so the HealingLoader plays at least one full cycle
// instead of flashing. A component that mounts with its data already there is never held.
//
//   const showLoading = useMinimumLoading(patient.isPending);
//   if (showLoading) return <PageSkeleton variant="patient" />;
export function useMinimumLoading(loading: boolean | undefined, ms = IN_PAGE_LOADER_MIN_MS) {
  const [waited, setWaited] = useState(() => !loading || ms <= 0);

  useEffect(() => {
    if (waited) return;
    const timer = setTimeout(() => setWaited(true), ms);
    return () => clearTimeout(timer);
  }, [waited, ms]);

  return Boolean(loading) || !waited;
}
