"use client";

import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent, type Ref } from "react";
import { followAnchor, placeBelowOrAbove } from "@/shared/lib/floating";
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
// Which grid shows: days of a month, months of a year, or a block of 12 years.
type View = "days" | "months" | "years";
const YEAR_BLOCK = 12;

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
  const [view, setView] = useState<View>("days");
  // The popover floats (fixed) so a Dialog's scrolling body cannot clip it.
  const [floatStyle, setFloatStyle] = useState<CSSProperties>({});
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
    setView(kind === "month" ? "months" : "days");
    setTime(kind === "datetime-local" ? (value.slice(11, 16) || `${pad(now.getHours())}:${pad(now.getMinutes())}`) : "");
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const place = () => {
      if (wrapRef.current) setFloatStyle(placeBelowOrAbove(wrapRef.current, { wanted: 380, matchWidth: false }).style);
    };
    place();
    return followAnchor(place);
  }, [open]);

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
  }, [open, focus, view]);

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
    const steps: Record<string, number> =
      view === "days" ? { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } : { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
    if (e.key in steps) {
      e.preventDefault();
      const n = steps[e.key]!;
      setFocus((f) =>
        view === "days" ? addDays(f, n) : view === "months" ? new Date(f.getFullYear(), f.getMonth() + n, 1) : new Date(f.getFullYear() + n, f.getMonth(), 1),
      );
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      const n = e.key === "PageUp" ? -1 : 1;
      setFocus((f) =>
        view === "days"
          ? new Date(f.getFullYear(), f.getMonth() + n, Math.min(f.getDate(), 28))
          : new Date(f.getFullYear() + n * (view === "years" ? YEAR_BLOCK : 1), f.getMonth(), 1),
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (view === "years") pickYear(focus.getFullYear());
      else if (view === "months") pickMonth(focus.getMonth());
      else pickDay(isoDay(focus));
    }
  };

  const shift = (n: number) =>
    setFocus((f) =>
      view === "years"
        ? new Date(f.getFullYear() + n * YEAR_BLOCK, f.getMonth(), 1)
        : view === "months"
          ? new Date(f.getFullYear() + n, f.getMonth(), 1)
          : new Date(f.getFullYear(), f.getMonth() + n, 1),
    );

  // A year picked in the years grid opens that year's months.
  const pickYear = (y: number) => {
    setFocus((f) => new Date(y, f.getMonth(), 1));
    setView("months");
  };

  // A month picked: MonthPicker saves it; the date pickers open that month's days.
  const pickMonth = (m: number) => {
    const y = focus.getFullYear();
    if (kind === "month") {
      const iso = isoMonth(y, m);
      if (!monthDisabled(iso)) commit(iso);
      return;
    }
    setFocus((f) => new Date(y, m, Math.min(f.getDate(), new Date(y, m + 1, 0).getDate())));
    setView("days");
  };

  // The title in the header steps out: days, then months, then years.
  const zoomOut = () => setView((v) => (v === "days" ? "months" : "years"));

  const pickToday = () => {
    const now = new Date();
    if (kind === "month") commit(isoMonth(now.getFullYear(), now.getMonth()));
    else if (kind === "datetime-local") commit(`${isoDay(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`);
    else commit(isoDay(now));
  };

  const year = focus.getFullYear();
  const monthIdx = focus.getMonth();
  const selectedDay = selected.slice(0, 10);
  const cell = "relative grid h-9 place-items-center rounded-sm text-label font-mono focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:text-ink-muted disabled:opacity-50";
  // Today (or this month, this year): a small teal bar under the label, so it stays visible when selected.
  const nowMark = (isNow: boolean, isSel: boolean) => (isNow ? <span aria-hidden className={`absolute bottom-1 h-0.5 w-3 rounded-pill ${isSel ? "bg-on-primary" : "bg-primary"}`} /> : null);

  const startYear = Math.floor(year / YEAR_BLOCK) * YEAR_BLOCK;
  let grid;
  if (view === "years") {
    const minY = minS ? Number(minS.slice(0, 4)) : -Infinity;
    const maxY = maxS ? Number(maxS.slice(0, 4)) : Infinity;
    grid = (
      <div ref={gridRef} role="grid" aria-label={`${startYear} to ${startYear + YEAR_BLOCK - 1}`} onKeyDown={onGridKey} className="grid grid-cols-3 gap-1">
        {Array.from({ length: YEAR_BLOCK }, (_, i) => {
          const y = startYear + i;
          const isSel = selected.slice(0, 4) === String(y);
          const isNow = today.slice(0, 4) === String(y);
          return (
            <button
              key={y}
              type="button"
              tabIndex={y === year ? 0 : -1}
              aria-pressed={isSel}
              aria-label={`${y}`}
              disabled={y < minY || y > maxY}
              onClick={() => pickYear(y)}
              className={`${cell} ${isSel ? "bg-primary text-on-primary" : "text-ink hover:bg-primary-soft"}`}
            >
              {y}
              {nowMark(isNow, isSel)}
            </button>
          );
        })}
      </div>
    );
  } else if (view === "months") {
    grid = (
      <div ref={gridRef} role="grid" aria-label={`${year}`} onKeyDown={onGridKey} className="grid grid-cols-3 gap-1">
        {MONTHS.map((name, i) => {
          const iso = isoMonth(year, i);
          const isSel = selected.slice(0, 7) === iso;
          const isNow = today.slice(0, 7) === iso;
          return (
            <button
              key={name}
              type="button"
              tabIndex={i === monthIdx ? 0 : -1}
              aria-pressed={isSel}
              aria-label={`${name} ${year}`}
              disabled={monthDisabled(iso)}
              onClick={() => pickMonth(i)}
              className={`${cell} font-sans ${isSel ? "bg-primary text-on-primary" : "text-ink hover:bg-primary-soft"}`}
            >
              {name.slice(0, 3)}
              {nowMark(isNow, isSel)}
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
            <span key={d} className={`grid h-7 place-items-center text-caption ${d === "Sa" || d === "Su" ? "text-ink-muted/70" : "font-medium text-ink-muted"}`}>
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
            const weekend = d.getDay() === 0 || d.getDay() === 6;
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
                className={`${cell} ${isSel ? "bg-primary font-semibold text-on-primary" : weekend ? "text-ink-muted hover:bg-primary-soft" : "text-ink hover:bg-primary-soft"}`}
              >
                {i + 1}
                {nowMark(isNow, isSel)}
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
          style={floatStyle}
          className="absolute top-full left-0 z-50 mt-1 w-72 overflow-y-auto rounded-md border border-border bg-surface p-3 text-ink shadow-overlay"
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label={view === "years" ? "Previous years" : view === "months" ? "Previous year" : "Previous month"} onClick={() => shift(-1)} className={navBtn}>
              <ChevronLeft size={16} aria-hidden />
            </button>
            {view === "years" ? (
              <span className="text-label font-medium" aria-live="polite">
                {startYear} – {startYear + YEAR_BLOCK - 1}
              </span>
            ) : (
              <button
                type="button"
                onClick={zoomOut}
                aria-label={view === "days" ? `${MONTHS[monthIdx]} ${year}, choose month and year` : `${year}, choose year`}
                className="flex items-center gap-1 rounded-sm px-2 py-1 text-label font-medium text-ink hover:bg-surface-sunken"
              >
                <span aria-live="polite">{view === "months" ? year : `${MONTHS[monthIdx]} ${year}`}</span>
                <ChevronDown size={14} aria-hidden />
              </button>
            )}
            <button type="button" aria-label={view === "years" ? "Next years" : view === "months" ? "Next year" : "Next month"} onClick={() => shift(1)} className={navBtn}>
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
