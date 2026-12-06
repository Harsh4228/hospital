"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type Ref } from "react";
import { EASE_OUT, prefersReducedMotion } from "@/shared/lib/motion";
import { controlClass } from "./field";

// Date, date-time and month fields: DatePicker, DateTimePicker, MonthPicker. Each is a drop-in for
// <Input type="date|datetime-local|month">: the real native input stays in the page (typing,
// <label htmlFor>, react-hook-form `register`, controlled value/onChange all work as before), and a
// calendar button opens a popover in the design system. The value keeps the native format:
// YYYY-MM-DD, YYYY-MM-DDTHH:mm, YYYY-MM. min/max are honoured in the popover too.
//
//   <Field label="Expiry" htmlFor="adj-expiry" error={errors.expiryDate?.message}>
//     <DatePicker id="adj-expiry" invalid={!!errors.expiryDate} {...register("expiryDate")} />
//   </Field>
//   <MonthPicker id="att-month" value={month} onChange={(e) => setMonth(e.target.value)} />

type Kind = "date" | "datetime-local" | "month";

export interface DatePickerProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  invalid?: boolean;
  ref?: Ref<HTMLInputElement>;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const pad = (n: number) => String(n).padStart(2, "0");
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isoMonth = (y: number, m: number) => `${y}-${pad(m + 1)}`;
const parseDay = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// Sets the native input's value the way the browser would, so React (controlled onChange) and
// react-hook-form (register) both see an ordinary input event.
function setNativeValue(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

function Picker({ kind, invalid = false, className = "", ref, disabled, readOnly, min, max, ...props }: DatePickerProps & { kind: Kind }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState("");
  const [selected, setSelected] = useState("");
  // The day (or month, for MonthPicker) that has keyboard focus in the grid.
  const [focus, setFocus] = useState<Date>(() => new Date(2000, 0, 1));
  const [time, setTime] = useState("");
  const [reduced, setReduced] = useState(false);

  const minS = typeof min === "string" ? min : min != null ? String(min) : "";
  const maxS = typeof max === "string" ? max : max != null ? String(max) : "";
  const label = kind === "month" ? "Choose month" : "Choose date";

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  // Client-only reads (today, the input's value, reduced motion) happen here, on open, not in render.
  const openPopover = () => {
    const value = inputRef.current?.value ?? "";
    const now = new Date();
    setToday(isoDay(now));
    setSelected(value);
    setReduced(prefersReducedMotion());
    const start = kind === "month" ? (/^\d{4}-\d{2}$/.test(value) ? parseDay(`${value}-01`) : null) : parseDay(value);
    setFocus(start ?? now);
    setTime(kind === "datetime-local" ? (value.slice(11, 16) || `${pad(now.getHours())}:${pad(now.getMinutes())}`) : "");
    setOpen(true);
  };

  // Close on a click outside.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent | MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Keep keyboard focus on the focused cell as it moves.
  useEffect(() => {
    if (!open) return;
    gridRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
  }, [open, focus]);

  const commit = (value: string, keepOpen = false) => {
    if (inputRef.current) setNativeValue(inputRef.current, value);
    setSelected(value);
    if (!keepOpen) close(true);
  };

  const dayDisabled = (iso: string) => (minS !== "" && iso < minS.slice(0, 10)) || (maxS !== "" && iso > maxS.slice(0, 10));
  const monthDisabled = (iso: string) => (minS !== "" && iso < minS.slice(0, 7)) || (maxS !== "" && iso > maxS.slice(0, 7));

  const pickDay = (iso: string) => {
    if (dayDisabled(iso)) return;
    if (kind === "datetime-local") commit(`${iso}T${TIME_RE.test(time) ? time : "00:00"}`, true);
    else commit(iso);
  };

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const month = kind === "month";
    const steps: Record<string, number> = month
      ? { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }
      : { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in steps) {
      e.preventDefault();
      const n = steps[e.key]!;
      setFocus((f) => (month ? new Date(f.getFullYear(), f.getMonth() + n, 1) : addDays(f, n)));
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      const n = e.key === "PageUp" ? -1 : 1;
      setFocus((f) => (month ? new Date(f.getFullYear() + n, f.getMonth(), 1) : new Date(f.getFullYear(), f.getMonth() + n, Math.min(f.getDate(), 28))));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (month) {
        const iso = isoMonth(focus.getFullYear(), focus.getMonth());
        if (!monthDisabled(iso)) commit(iso);
      } else pickDay(isoDay(focus));
    }
  };

  const shift = (n: number) =>
    setFocus((f) => (kind === "month" ? new Date(f.getFullYear() + n, f.getMonth(), 1) : new Date(f.getFullYear(), f.getMonth() + n, 1)));

  const pickToday = () => {
    const now = new Date();
    if (kind === "month") commit(isoMonth(now.getFullYear(), now.getMonth()));
    else if (kind === "datetime-local") commit(`${isoDay(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`);
    else commit(isoDay(now));
  };

  const year = focus.getFullYear();
  const monthIdx = focus.getMonth();
  const selectedDay = selected.slice(0, 10);
  const cell = "grid h-9 place-items-center rounded-sm text-label font-mono disabled:cursor-not-allowed disabled:text-ink-muted disabled:opacity-50";

  let grid;
  if (kind === "month") {
    grid = (
      <div ref={gridRef} role="grid" aria-label={`${year}`} onKeyDown={onGridKey} className="grid grid-cols-3 gap-1">
        {MONTHS.map((name, i) => {
          const iso = isoMonth(year, i);
          const isSel = selected === iso;
          const isNow = today.slice(0, 7) === iso;
          return (
            <button
              key={name}
              type="button"
              tabIndex={i === monthIdx ? 0 : -1}
              aria-pressed={isSel}
              aria-label={`${name} ${year}`}
              disabled={monthDisabled(iso)}
              onClick={() => commit(iso)}
              className={`${cell} font-sans ${isSel ? "bg-primary text-on-primary" : "text-ink hover:bg-primary-soft"} ${isNow && !isSel ? "ring-1 ring-primary" : ""}`}
            >
              {name.slice(0, 3)}
            </button>
          );
        })}
      </div>
    );
  } else {
    const first = new Date(year, monthIdx, 1);
    const lead = (first.getDay() + 6) % 7; // Monday first
    const days = new Date(year, monthIdx + 1, 0).getDate();
    const focusIso = isoDay(focus);
    grid = (
      <div ref={gridRef} role="grid" aria-label={`${MONTHS[monthIdx]} ${year}`} onKeyDown={onGridKey}>
        <div className="mb-1 grid grid-cols-7 gap-0.5" aria-hidden>
          {WEEKDAYS.map((d) => (
            <span key={d} className="grid h-7 place-items-center text-caption text-ink-muted">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {Array.from({ length: lead }, (_, i) => (
            <span key={`b${i}`} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const d = new Date(year, monthIdx, i + 1);
            const iso = isoDay(d);
            const isSel = iso === selectedDay;
            const isNow = iso === today;
            return (
              <button
                key={iso}
                type="button"
                tabIndex={iso === focusIso ? 0 : -1}
                aria-pressed={isSel}
                aria-current={isNow ? "date" : undefined}
                aria-label={d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                disabled={dayDisabled(iso)}
                onClick={() => {
                  setFocus(d);
                  pickDay(iso);
                }}
                className={`${cell} ${isSel ? "bg-primary text-on-primary" : "text-ink hover:bg-primary-soft"} ${isNow && !isSel ? "ring-1 ring-primary" : ""}`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const navBtn = "grid size-8 place-items-center rounded-sm text-ink-muted hover:bg-surface-sunken";
  const footBtn = "rounded-sm px-2 py-1 text-label font-medium text-primary hover:bg-primary-soft";

  return (
    <div ref={wrapRef} className={`relative w-full ${className.replace(/\bfont-mono\b/g, "")}`}>
      <input
        ref={(el) => {
          inputRef.current = el;
          assignRef(ref, el);
        }}
        type={kind}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid && props.id ? `${props.id}-error` : undefined}
        disabled={disabled}
        readOnly={readOnly}
        min={min}
        max={max}
        className={`${controlClass(invalid)} pr-10 font-mono [&::-webkit-calendar-picker-indicator]:hidden`}
        {...props}
      />
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled || readOnly}
        onClick={() => (open ? close(false) : openPopover())}
        className="absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-sm text-ink-muted hover:text-ink disabled:cursor-not-allowed"
      >
        <CalendarDays size={20} aria-hidden />
      </button>
      {open && (
        <motion.div
          role="dialog"
          aria-label={label}
          initial={reduced ? false : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              close(true);
            }
          }}
          className="absolute top-full left-0 z-30 mt-1 w-72 rounded-md border border-border bg-surface p-3 text-ink shadow-overlay"
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label={kind === "month" ? "Previous year" : "Previous month"} onClick={() => shift(-1)} className={navBtn}>
              <ChevronLeft size={16} aria-hidden />
            </button>
            <span className="text-label font-medium" aria-live="polite">
              {kind === "month" ? year : `${MONTHS[monthIdx]} ${year}`}
            </span>
            <button type="button" aria-label={kind === "month" ? "Next year" : "Next month"} onClick={() => shift(1)} className={navBtn}>
              <ChevronRight size={16} aria-hidden />
            </button>
          </div>
          {grid}
          {kind === "datetime-local" && (
            <label className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 text-label text-ink">
              Time (24h)
              <input
                type="text"
                inputMode="numeric"
                placeholder="HH:mm"
                maxLength={5}
                value={time}
                aria-invalid={time !== "" && !TIME_RE.test(time) ? true : undefined}
                onChange={(e) => {
                  const t = e.target.value;
                  setTime(t);
                  if (TIME_RE.test(t) && selectedDay) commit(`${selectedDay}T${t}`, true);
                }}
                className={`${controlClass(time !== "" && !TIME_RE.test(time))} h-9 w-24 font-mono`}
              />
            </label>
          )}
          <div className="mt-3 flex items-center justify-between border-t border-border pt-2">
            <button type="button" onClick={() => commit("")} className={footBtn}>
              Clear
            </button>
            <div className="flex gap-1">
              <button type="button" onClick={pickToday} className={footBtn}>
                {kind === "month" ? "This month" : kind === "datetime-local" ? "Now" : "Today"}
              </button>
              {kind === "datetime-local" && (
                <button type="button" onClick={() => close(true)} className={footBtn}>
                  Done
                </button>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}

export function DatePicker(props: DatePickerProps) {
  return <Picker kind="date" {...props} />;
}

export function DateTimePicker(props: DatePickerProps) {
  return <Picker kind="datetime-local" {...props} />;
}

export function MonthPicker(props: DatePickerProps) {
  return <Picker kind="month" {...props} />;
}
