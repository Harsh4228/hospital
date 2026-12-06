"use client";

import { useSyncExternalStore } from "react";
import { todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";

const noSubscribe = () => () => {};

// Today in the hospital's time zone; only known in the browser (Cache Components).
export function useToday() {
  const { hospital } = useSessionInfo();
  return useSyncExternalStore(noSubscribe, () => todayIn(hospital.timezone), () => "");
}
