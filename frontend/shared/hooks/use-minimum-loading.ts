"use client";

import { useEffect, useState } from "react";

// How long a loader stays on screen at the least, once it has appeared. Lower it (or set 0) if
// staff find screens slow: data that is already loaded and cached never shows a loader at all.
export const LOADER_MIN_MS = 1500;

// useMinimumLoading: true while `loading` is true, and also until LOADER_MIN_MS has passed since
// the component first showed its loader, so the HealingLoader plays at least one full cycle
// instead of flashing. A component that mounts with its data already there is never held.
//
//   const showLoading = useMinimumLoading(patient.isPending);
//   if (showLoading) return <PageSkeleton variant="patient" />;
export function useMinimumLoading(loading: boolean | undefined, ms = LOADER_MIN_MS) {
  const [waited, setWaited] = useState(() => !loading || ms <= 0);

  useEffect(() => {
    if (waited) return;
    const timer = setTimeout(() => setWaited(true), ms);
    return () => clearTimeout(timer);
  }, [waited, ms]);

  return Boolean(loading) || !waited;
}
