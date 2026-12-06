"use client";

import { Bell, BellOff, Maximize } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Skeleton } from "@/shared/components/skeleton";
import { EASE_OUT } from "@/shared/lib/motion";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useQueueBoard } from "../hooks/use-appointments";
import type { QueueBoard } from "../types";

type Column = QueueBoard["doctors"][number];

// A soft two-note chime made in the browser (no audio file). Browsers only allow sound after a
// click, which is why the chime starts switched off and is switched on with a button.
function chime(context: AudioContext) {
  const now = context.currentTime;
  [880, 660].forEach((frequency, i) => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, now + i * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.25, now + i * 0.35 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.35 + 0.6);
    osc.connect(gain).connect(context.destination);
    osc.start(now + i * 0.35);
    osc.stop(now + i * 0.35 + 0.65);
  });
}

function useClock(timeZone: string) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 15_000);
    return () => clearInterval(timer);
  }, []);
  if (!now) return { time: "", day: "" };
  return {
    time: new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(now),
    day: new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone }).format(now),
  };
}

function NowToken({ column }: { column: Column }) {
  return (
    <div className="flex min-h-48 flex-col justify-between rounded-md bg-primary p-5 text-on-primary" aria-live="polite">
      <p className="text-[22px] font-medium leading-7">Now seeing</p>
      <AnimatePresence mode="popLayout" initial={false}>
        {column.now ? (
          <motion.div
            key={column.now.tokenNumber}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -40, opacity: 0 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
          >
            <p className="font-mono text-[112px] font-medium leading-none tracking-tight tabular-nums">{column.now.tokenNumber}</p>
            <p className="mt-2 truncate text-[26px] leading-8">{column.now.name}</p>
          </motion.div>
        ) : (
          <motion.p key="none" className="text-[28px] leading-9 opacity-90" initial={false} animate={{ opacity: 0.9 }}>
            Please wait to be called
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function DoctorColumn({ column }: { column: Column }) {
  return (
    <section aria-label={column.doctor.name} className="flex min-w-0 flex-col gap-4 rounded-md border border-border bg-surface p-5">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="truncate text-[28px] font-semibold leading-9">{column.doctor.name}</h2>
          <p className="truncate text-[20px] leading-7 text-ink-muted">{column.doctor.specialty ?? column.doctor.department ?? " "}</p>
        </div>
        {column.room && (
          <p className="shrink-0 rounded-sm border border-border-strong px-3 py-1 text-[20px] leading-7">
            Room <span className="font-mono font-medium">{column.room}</span>
          </p>
        )}
      </header>
      <NowToken column={column} />
      <div>
        <h3 className="text-[20px] font-medium leading-7 text-ink-muted">Next</h3>
        {column.next.length === 0 ? (
          <p className="mt-2 text-[22px] leading-8 text-ink-muted">Nobody waiting</p>
        ) : (
          <ol className="mt-2 flex flex-col divide-y divide-border">
            {column.next.map((n) => (
              <li key={n.tokenNumber} className="flex items-baseline gap-5 py-2">
                <span className="w-24 shrink-0 font-mono text-[44px] font-medium leading-none tabular-nums">{n.tokenNumber}</span>
                <span className="truncate text-[24px] leading-8">{n.name}</span>
              </li>
            ))}
          </ol>
        )}
        {column.waiting > column.next.length && (
          <p className="mt-2 text-[18px] leading-6 text-ink-muted">and {column.waiting - column.next.length} more waiting</p>
        )}
      </div>
    </section>
  );
}

// The waiting-room TV: for each doctor on duty, the token with them now and the next three.
// First names and last initials only. Refreshes every 10 seconds; chimes when a token is called.
export function QueueDisplay({ doctorId, departmentId }: { doctorId?: string; departmentId?: string }) {
  const { hospital } = useSessionInfo();
  const board = useQueueBoard({ doctorId, departmentId });
  const clock = useClock(hospital.timezone);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const lastTokens = useRef<Map<string, number | null> | null>(null);

  // Chime when any doctor's "now" token changes (not on the first load).
  useEffect(() => {
    const doctors = board.data?.doctors;
    if (!doctors) return;
    const current = new Map(doctors.map((d) => [d.doctor.id, d.now?.tokenNumber ?? null]));
    const before = lastTokens.current;
    lastTokens.current = current;
    if (!before || !sound || !audio.current) return;
    const called = [...current].some(([id, token]) => token !== null && before.get(id) !== token);
    if (called) chime(audio.current);
  }, [board.data, sound]);

  const toggleSound = () => {
    if (!sound) {
      audio.current ??= new AudioContext();
      void audio.current.resume();
      chime(audio.current);
    }
    setSound(!sound);
  };

  const doctors = board.data?.doctors ?? [];
  const columns = doctors.length <= 2 ? "lg:grid-cols-2" : doctors.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4";
  const stale = board.isError && board.data;

  return (
    <div className="flex min-h-screen flex-col gap-6 bg-ground p-6 text-ink lg:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-[32px] font-semibold leading-10">{board.data?.hospitalName ?? hospital.name}</h1>
          <p className="text-[20px] leading-7 text-ink-muted">Outpatient queue. Please have your token ready.</p>
        </div>
        <div className="flex items-end gap-6">
          <div className="text-right">
            <p className="font-mono text-[44px] font-medium leading-none tabular-nums">{clock.time}</p>
            <p className="mt-1 text-[18px] leading-6 text-ink-muted">{clock.day}</p>
          </div>
          {/* Controls for whoever sets the screen up; small, out of the way. */}
          <div className="flex gap-2 print:hidden">
            <Button variant="ghost" size="sm" onClick={toggleSound} aria-pressed={sound}>
              {sound ? <Bell size={16} aria-hidden /> : <BellOff size={16} aria-hidden />} {sound ? "Chime on" : "Chime off"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void document.documentElement.requestFullscreen?.()}>
              <Maximize size={16} aria-hidden /> Full screen
            </Button>
          </div>
        </div>
      </header>

      {stale && (
        <Alert tone="warning" title="Not updating">
          The screen lost contact with the server. It keeps trying; the tokens below may be out of date.
        </Alert>
      )}

      {board.isPending ? (
        <div className="grid flex-1 gap-6 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[28rem] w-full" />
          ))}
        </div>
      ) : board.isError && !board.data ? (
        <Alert tone="critical" title="The queue could not load">
          {board.error.message}
        </Alert>
      ) : doctors.length === 0 ? (
        <div className="grid flex-1 place-items-center">
          <p className="text-[32px] leading-10 text-ink-muted">No doctors are seeing patients right now.</p>
        </div>
      ) : (
        <div className={`grid flex-1 content-start gap-6 md:grid-cols-2 ${columns}`}>
          {doctors.map((d) => (
            <DoctorColumn key={d.doctor.id} column={d} />
          ))}
        </div>
      )}
    </div>
  );
}
