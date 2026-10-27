"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { useLogout } from "../hooks/use-auth";

const ACTIVITY_KEY = "hospital-last-activity";
const WARN_BEFORE_MS = 60_000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "scroll", "touchstart", "mousemove"] as const;

// Shared through localStorage, so activity in any tab keeps every tab logged in.
function readLastActivity() {
  try {
    return Number(localStorage.getItem(ACTIVITY_KEY)) || Date.now();
  } catch {
    return Date.now();
  }
}

function writeLastActivity(at: number) {
  try {
    localStorage.setItem(ACTIVITY_KEY, String(at));
  } catch {
    // Without storage, each tab tracks its own activity.
  }
}

// Logs out after the hospital's idle limit, with a one-minute warning first. A shared ward
// computer left open must not stay logged in as the last nurse who used it.
export function IdleLogout({ idleMinutes }: { idleMinutes: number }) {
  const router = useRouter();
  const logout = useLogout();
  const lastActivity = useRef(0);
  const lastShared = useRef(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const idleMs = idleMinutes * 60_000;

  const markActive = useCallback(() => {
    const now = Date.now();
    lastActivity.current = now;
    // Throttle storage writes; mousemove fires constantly.
    if (now - lastShared.current > 5_000) {
      lastShared.current = now;
      writeLastActivity(now);
    }
  }, []);

  useEffect(() => {
    lastActivity.current = Date.now();
    writeLastActivity(lastActivity.current);
    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, markActive, { passive: true });

    const timer = setInterval(() => {
      const last = Math.max(lastActivity.current, readLastActivity());
      const remaining = last + idleMs - Date.now();
      if (remaining <= 0) {
        clearInterval(timer);
        logout.mutate(undefined, { onSettled: () => router.replace("/login?reason=idle") });
      } else {
        setSecondsLeft(remaining <= WARN_BEFORE_MS ? Math.ceil(remaining / 1000) : null);
      }
    }, 1_000);

    return () => {
      clearInterval(timer);
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, markActive);
    };
    // logout and router are stable for the life of the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idleMs, markActive]);

  const stayLoggedIn = () => {
    const now = Date.now();
    lastActivity.current = now;
    writeLastActivity(now);
    setSecondsLeft(null);
  };

  return (
    <Dialog
      open={secondsLeft !== null}
      onClose={stayLoggedIn}
      title="Are you still there?"
      footer={<Button onClick={stayLoggedIn}>Stay logged in</Button>}
    >
      <p>
        For patient privacy you will be logged out in <span className="font-mono font-semibold">{secondsLeft}</span> seconds.
      </p>
    </Dialog>
  );
}
