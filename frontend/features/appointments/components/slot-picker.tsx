"use client";

import { PanelLoader } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { useSlots } from "../hooks/use-appointments";

// A doctor's slots on a day as buttons: free ones can be chosen; taken and past ones say so in
// words and cannot be.
export function SlotPicker({ doctorId, date, value, onChange }: { doctorId: string; date: string; value: string; onChange: (time: string) => void }) {
  const slots = useSlots(doctorId, date);
  const showLoading = useMinimumLoading(slots.isPending);
  if (showLoading || slots.isPending) return <PanelLoader label="Loading slots" />;
  if (slots.isError) return <p className="text-critical">{slots.error.message}</p>;
  const day = slots.data;
  if (day.doctor.onLeave) return <p className="text-ink-muted">{day.doctor.fullName} is on leave that day.</p>;
  if (day.slots.length === 0) return <p className="text-ink-muted">{day.doctor.fullName} has no sessions that day.</p>;
  const free = day.slots.filter((s) => s.available).length;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-label text-ink-muted">
        {free} of {day.slots.length} slots free{day.doctor.sessions[0]?.room ? ` · ${day.doctor.sessions[0].room}` : ""}
      </p>
      <div role="group" aria-label="Time" className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
        {day.slots.map((s) => {
          const chosen = value === s.time;
          return (
            <button
              key={s.time}
              type="button"
              disabled={!s.available}
              aria-pressed={chosen}
              title={s.taken ? "Booked" : !s.available ? "Past" : undefined}
              onClick={() => onChange(s.time)}
              className={`flex flex-col items-center rounded-sm border px-2 py-1.5 font-mono ${
                chosen
                  ? "border-primary bg-primary text-on-primary"
                  : s.available
                    ? "border-border-strong bg-surface hover:border-primary"
                    : "cursor-not-allowed border-border bg-surface-sunken text-ink-muted"
              }`}
            >
              {s.time}
              <span className="font-sans text-caption">{s.taken ? "Booked" : !s.available ? "Past" : chosen ? "Chosen" : "Free"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
