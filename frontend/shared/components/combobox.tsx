"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type Ref } from "react";
import { followAnchor, placeBelowOrAbove } from "@/shared/lib/floating";
import { controlClass } from "./field";
import { Skeleton } from "./skeleton";

// A searchable pick-list for long lists: doctors, services, tariffs, companies, departments, wards.
// Follows the WAI-ARIA combobox pattern: the text box has role="combobox" and points at a listbox
// with aria-activedescendant; arrow keys move, Enter chooses, Escape closes, typing filters. Each
// option can carry a caption line (department, hours, code). Short fixed lists (status, gender,
// payment mode) stay a native Select.
//
// With React Hook Form, through a Controller (value, onChange, onBlur, name and ref come from field):
//   <Controller control={control} name="doctorId" render={({ field }) => (
//     <Combobox id="appt-doctor" invalid={!!errors.doctorId} options={doctorOptions} loading={doctors.isPending} {...field} />
//   )} />
//
// Async options: pass `onSearchChange` (the caller fetches with the text, debounced) and the found
// `options`; they are then shown as given, not filtered again here. `selectedLabel` names the
// current value when it is not among the options found.

export interface ComboboxOption {
  value: string;
  label: string;
  // A second, quieter line: department, hours, code, price.
  caption?: string;
  disabled?: boolean;
}

interface ComboboxProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: ComboboxOption[];
  onBlur?: () => void;
  name?: string;
  invalid?: boolean;
  disabled?: boolean;
  // Shows placeholder rows in the list instead of options.
  loading?: boolean;
  placeholder?: string;
  // Shown when nothing matches, or the list is empty.
  emptyMessage?: string;
  onSearchChange?: (search: string) => void;
  selectedLabel?: string;
  className?: string;
  ref?: Ref<HTMLInputElement>;
  // Needed only without a Field label (filters in a toolbar).
  "aria-label"?: string;
}

const matches = (option: ComboboxOption, search: string) => {
  const q = search.trim().toLowerCase();
  return q === "" || option.label.toLowerCase().includes(q) || (option.caption?.toLowerCase().includes(q) ?? false);
};

// The first option that can be chosen, from `from` in direction `step`; -1 when there is none.
const nextEnabled = (list: ComboboxOption[], from: number, step: 1 | -1) => {
  for (let i = from; i >= 0 && i < list.length; i += step) if (!list[i]!.disabled) return i;
  return -1;
};

export function Combobox({
  id,
  value,
  onChange,
  options,
  onBlur,
  name,
  invalid = false,
  disabled = false,
  loading = false,
  placeholder = "Type to search",
  emptyMessage = "Nothing matches. Try fewer letters.",
  onSearchChange,
  selectedLabel,
  className = "",
  ref,
  "aria-label": ariaLabel,
}: ComboboxProps) {
  const listId = `${id}-listbox`;
  const optionPrefix = `${id}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}-option`;
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(-1);
  // The list floats (fixed) so a Dialog's scrolling body cannot clip it.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [floatStyle, setFloatStyle] = useState<CSSProperties>({});

  useEffect(() => {
    if (!open) return;
    const place = () => {
      if (wrapRef.current) setFloatStyle(placeBelowOrAbove(wrapRef.current).style);
    };
    place();
    return followAnchor(place);
  }, [open]);

  const selected = options.find((o) => o.value === value);
  const shownLabel = selected?.label ?? (value ? (selectedLabel ?? "") : "");
  const filter = (text: string) => (onSearchChange ? options : options.filter((o) => matches(o, text)));
  const visible = useMemo(() => (onSearchChange ? options : options.filter((o) => matches(o, search))), [onSearchChange, options, search]);

  const openList = () => {
    if (disabled) return;
    setOpen(true);
    const current = visible.findIndex((o) => o.value === value && !o.disabled);
    setActive(current >= 0 ? current : nextEnabled(visible, 0, 1));
  };

  const close = () => {
    setOpen(false);
    setActive(-1);
    if (search !== "") {
      setSearch("");
      onSearchChange?.("");
    }
  };

  const choose = (option: ComboboxOption | undefined) => {
    if (!option || option.disabled) return;
    onChange(option.value);
    close();
  };

  // Keep the active option in view while moving with the keys.
  useEffect(() => {
    if (!open || active < 0) return;
    document.getElementById(`${optionPrefix}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, optionPrefix]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        e.preventDefault();
        if (!open) return openList();
        const down = e.key === "ArrowDown";
        const next = nextEnabled(visible, down ? active + 1 : active - 1, down ? 1 : -1);
        if (next >= 0) setActive(next);
        return;
      }
      case "Home":
      case "End":
        if (!open) return;
        e.preventDefault();
        setActive(e.key === "Home" ? nextEnabled(visible, 0, 1) : nextEnabled(visible, visible.length - 1, -1));
        return;
      case "Enter":
        // Closed, Enter submits the form as usual; open, it chooses the active option.
        if (!open) return;
        e.preventDefault();
        choose(visible[active]);
        return;
      case "Escape":
        if (!open) return;
        e.preventDefault();
        close();
        return;
      case "Tab":
        if (open) close();
        return;
    }
  };

  const activeId = open && active >= 0 && visible[active] ? `${optionPrefix}-${active}` : undefined;

  return (
    <div ref={wrapRef} className={`relative w-full ${className}`}>
      {name && <input type="hidden" name={name} value={value} />}
      <input
        ref={ref}
        id={id}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        aria-busy={loading || undefined}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        // While open the box holds the search; the current choice stays readable as the placeholder.
        value={open ? search : shownLabel}
        placeholder={shownLabel || placeholder}
        className={`${controlClass(invalid)} truncate pr-10 ${open && shownLabel ? "placeholder:text-ink" : "placeholder:text-ink-muted"}`}
        onClick={() => {
          if (!open) openList();
        }}
        onChange={(e) => {
          const text = e.target.value;
          setSearch(text);
          onSearchChange?.(text);
          setOpen(true);
          setActive(nextEnabled(filter(text), 0, 1));
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          if (open) close();
          onBlur?.();
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={open ? "Hide options" : "Show options"}
        disabled={disabled}
        // Keep focus in the text box while the list opens or closes.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) return close();
          document.getElementById(id)?.focus();
          openList();
        }}
        className="absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-sm text-ink-muted disabled:cursor-not-allowed"
      >
        <ChevronDown size={16} aria-hidden className={`motion-safe:transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {/* Always in the page so aria-controls points at it; hidden while closed. It floats, so it
          is one of the few places with shadow-overlay. */}
      <div
        hidden={!open}
        style={floatStyle}
        className="absolute inset-x-0 top-full z-50 mt-1 flex flex-col overflow-hidden rounded-md border border-border bg-surface shadow-overlay motion-safe:animate-[rise-in_140ms_cubic-bezier(0.2,0.8,0.2,1)_both]"
      >
        <ul id={listId} role="listbox" aria-label={ariaLabel ?? "Options"} className="max-h-72 min-h-0 overflow-y-auto empty:hidden py-1">
          {open &&
            !loading &&
            visible.map((option, i) => {
              const isSelected = option.value === value;
              return (
                <li
                  key={option.value || "__none"}
                  id={`${optionPrefix}-${i}`}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={option.disabled || undefined}
                  // Keep focus in the text box, so blur does not close the list before the click.
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => {
                    if (!option.disabled) setActive(i);
                  }}
                  onClick={() => choose(option)}
                  className={[
                    "flex items-start gap-2 px-3 py-2",
                    i === active ? "bg-primary-soft" : "",
                    option.disabled ? "cursor-not-allowed text-ink-muted" : "cursor-pointer text-ink",
                  ].join(" ")}
                >
                  <Check size={16} aria-hidden className={`mt-0.5 shrink-0 text-primary ${isSelected ? "" : "invisible"}`} />
                  <span className="flex min-w-0 flex-col">
                    <span className="text-body">{option.label}</span>
                    {option.caption && <span className="text-caption text-ink-muted">{option.caption}</span>}
                  </span>
                </li>
              );
            })}
        </ul>
        {open && loading && (
          <div role="status" className="flex flex-col gap-3 p-3">
            <span className="sr-only">Finding options…</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <Skeleton className={`h-4 ${i % 2 ? "w-1/2" : "w-2/3"}`} />
                <Skeleton className="h-3 w-1/3" />
              </div>
            ))}
          </div>
        )}
        {open && !loading && visible.length === 0 && (
          <p role="status" className="p-3 text-label text-ink-muted">
            {emptyMessage}
          </p>
        )}
      </div>
    </div>
  );
}
