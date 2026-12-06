"use client";

import { Check, ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type Ref,
  type SelectHTMLAttributes,
} from "react";
import { followAnchor, placeBelowOrAbove } from "@/shared/lib/floating";
import { EASE_OUT, prefersReducedMotion } from "@/shared/lib/motion";
import { controlClass } from "./field";

// Hospital's dropdown for short fixed lists (status, gender, payment mode). For long or searched
// lists (doctors, services, tariffs, companies) use Combobox from combobox.tsx.
//
//   <Select id="pay-mode" invalid={!!errors.mode} {...register("mode")}>...</Select>
//
// `className` sizes the control (max-w-48, font-mono); it goes on the wrapper.
//
// How it works: a real native <select> stays in the page as the source of truth. It carries id,
// name, ref, value, onChange, onBlur, disabled, required and aria-*, so React Hook Form's register,
// <label htmlFor>, form submit and tests (user.selectOptions) behave exactly as before.
//
// Accessibility: the native select is visually hidden (sr-only, not display:none), stays focusable
// and keeps its label, so a screen reader meets ONE control: a labelled native combobox with its
// options. The visible trigger and the popover list are aria-hidden with tabIndex -1: a mouse opens
// them, and so do keys (arrows, Enter, Space, Alt+Down) pressed while the native select has focus.
// Focus never leaves the native select, so it also "returns to the trigger" after a pick. While the
// list is open, a polite live region reads the highlighted option. The trigger's label is drawn
// with CSS content (data-label) so text queries in tests do not find the selected text twice.

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  ref?: Ref<HTMLSelectElement>;
}

type Item =
  | { kind: "group"; label: string; key: string }
  | { kind: "option"; index: number; value: string; label: string; disabled: boolean; key: string };

interface Snapshot {
  label: string;
  selectedIndex: number;
  disabled: boolean;
  items: Item[];
  sig: string;
}

const EMPTY: Snapshot = { label: "", selectedIndex: -1, disabled: false, items: [], sig: "" };

const valueDesc = () => Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!;
const indexDesc = () => Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "selectedIndex")!;

function read(el: HTMLSelectElement): Snapshot {
  const items: Item[] = [];
  let index = 0;
  const addOption = (o: HTMLOptionElement, groupDisabled: boolean) => {
    items.push({ kind: "option", index, value: o.value, label: o.text, disabled: o.disabled || groupDisabled, key: `o${index}` });
    index++;
  };
  for (const child of Array.from(el.children)) {
    if (child instanceof HTMLOptGroupElement) {
      items.push({ kind: "group", label: child.label, key: `g${items.length}` });
      for (const o of Array.from(child.children)) if (o instanceof HTMLOptionElement) addOption(o, child.disabled);
    } else if (child instanceof HTMLOptionElement) addOption(child, false);
  }
  const selectedIndex = el.selectedIndex;
  const shown = el.options[selectedIndex] ?? el.options[0];
  const label = shown?.text ?? "";
  const sig = JSON.stringify([selectedIndex, label, el.disabled, items]);
  return { label, selectedIndex, disabled: el.disabled, items, sig };
}

const enabledOptions = (items: Item[]) => items.filter((i): i is Extract<Item, { kind: "option" }> => i.kind === "option" && !i.disabled);

export function Select({ invalid = false, className = "", children, ref, onKeyDown, ...props }: SelectProps) {
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1); // option index (select.options index)
  const [placement, setPlacement] = useState<"down" | "up">("down");
  // The list floats (fixed) so a Dialog's scrolling body cannot clip it.
  const [floatStyle, setFloatStyle] = useState<CSSProperties>({});
  const [reduced, setReduced] = useState(true);
  // An uncontrolled defaultValue whose option loads later (see the pending value below).
  const initialDefault = useRef(props.value === undefined ? props.defaultValue : undefined);
  const typeahead = useRef({ text: "", timer: 0 as ReturnType<typeof setTimeout> | 0 });

  const sync = useCallback(() => {
    const el = selectRef.current;
    if (!el) return;
    const next = read(el);
    setSnap((prev) => (prev.sig === next.sig ? prev : next));
  }, []);

  // A value written before its option exists (RHF register/reset/values while the doctor or ward
  // list is still loading) is dropped by a native select. Remember it and apply it once the
  // option arrives, so the field and the trigger show the right choice.
  const pending = useRef<string | null>(null);

  const setRefs = useCallback(
    (el: HTMLSelectElement | null) => {
      selectRef.current = el;
      // Wrap the setters before RHF's ref callback runs: it writes the default value right away.
      // RHF setValue/reset later assign `.value` straight on the element too; the wrappers also
      // refresh the trigger.
      if (el && !Object.prototype.hasOwnProperty.call(el, "value")) {
        const v = valueDesc();
        const s = indexDesc();
        const initial = initialDefault.current;
        if (typeof initial === "string" && initial !== "") pending.current = initial;
        Object.defineProperty(el, "value", {
          configurable: true,
          get() {
            return v.get!.call(this);
          },
          set(x: string) {
            v.set!.call(this, x);
            pending.current = v.get!.call(this) === String(x) ? null : String(x);
            sync();
          },
        });
        Object.defineProperty(el, "selectedIndex", {
          configurable: true,
          get() {
            return s.get!.call(this);
          },
          set(x: number) {
            s.set!.call(this, x);
            pending.current = null;
            sync();
          },
        });
      }
      if (typeof ref === "function") return ref(el);
      if (ref) ref.current = el;
    },
    [ref, sync],
  );

  const applyPending = useCallback(() => {
    const el = selectRef.current;
    const want = pending.current;
    if (el && want !== null && Array.from(el.options).some((o) => o.value === want)) {
      valueDesc().set!.call(el, want);
      pending.current = null;
    }
  }, []);

  // Re-read after every render: a controlled `value` or changed children arrive this way.
  useLayoutEffect(() => {
    applyPending();
    sync();
  });

  // Watch the options: a list that loads or changes after mount re-syncs, and a remembered
  // value is applied once its option exists.
  useLayoutEffect(() => {
    const el = selectRef.current;
    if (!el) return;
    const observer = new MutationObserver(() => {
      applyPending();
      sync();
    });
    const onUserChange = () => {
      pending.current = null;
    };
    el.addEventListener("input", onUserChange);
    observer.observe(el, { childList: true, subtree: true, attributes: true, characterData: true });
    const form = el.form;
    const onReset = () => setTimeout(sync, 0);
    form?.addEventListener("reset", onReset);
    // Only on change: re-rendering between a select's input and change events would let React
    // put a controlled value back before onChange sees the new one.
    el.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      form?.removeEventListener("reset", onReset);
      el.removeEventListener("change", sync);
      el.removeEventListener("input", onUserChange);
    };
  }, [sync, applyPending]);

  const close = useCallback(() => {
    setOpen(false);
    setActive(-1);
  }, []);

  const openList = () => {
    const el = selectRef.current;
    if (!el || el.disabled) return;
    const fresh = read(el);
    setSnap(fresh);
    const enabled = enabledOptions(fresh.items);
    const current = enabled.find((o) => o.index === fresh.selectedIndex);
    setActive(current?.index ?? enabled[0]?.index ?? -1);
    // Measure in the event, never during render (Cache Components).
    if (wrapRef.current && typeof window !== "undefined") {
      const { style, side } = placeBelowOrAbove(wrapRef.current);
      setPlacement(side);
      setFloatStyle(style);
    }
    setReduced(prefersReducedMotion());
    setOpen(true);
  };

  const pick = (index: number) => {
    const el = selectRef.current;
    const option = el?.options[index];
    if (!el || !option || option.disabled || (option.parentElement instanceof HTMLOptGroupElement && option.parentElement.disabled)) return;
    close();
    el.focus();
    if (el.selectedIndex === index) return;
    // The native setter, then bubbling events: RHF listens for change/input, React's onChange too.
    valueDesc().set!.call(el, option.value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    sync();
  };

  // Close on a click outside.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: Event) => {
      if (!wrapRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, close]);

  // Follow the control while open (the dialog or page scrolls under a fixed list).
  useEffect(() => {
    if (!open) return;
    return followAnchor(() => {
      if (wrapRef.current) setFloatStyle(placeBelowOrAbove(wrapRef.current).style);
    });
  }, [open]);

  // Keep the highlighted (on open: the selected) row in view.
  useEffect(() => {
    if (!open || active < 0) return;
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  const move = (step: 1 | -1 | "home" | "end") => {
    const enabled = enabledOptions(snap.items);
    if (enabled.length === 0) return;
    if (step === "home") return setActive(enabled[0]!.index);
    if (step === "end") return setActive(enabled[enabled.length - 1]!.index);
    const at = enabled.findIndex((o) => o.index === active);
    const next = at < 0 ? (step === 1 ? 0 : enabled.length - 1) : Math.min(enabled.length - 1, Math.max(0, at + step));
    setActive(enabled[next]!.index);
  };

  const typeAhead = (char: string) => {
    const t = typeahead.current;
    if (t.timer) clearTimeout(t.timer);
    t.text += char.toLowerCase();
    t.timer = setTimeout(() => (t.text = ""), 500);
    const enabled = enabledOptions(snap.items);
    const repeat = t.text.length > 1 && t.text.split("").every((c) => c === t.text[0]);
    const prefix = repeat ? t.text[0]! : t.text;
    const at = enabled.findIndex((o) => o.index === active);
    const ordered = t.text.length === 1 || repeat ? [...enabled.slice(at + 1), ...enabled.slice(0, at + 1)] : [...enabled.slice(at), ...enabled.slice(0, at)];
    const hit = ordered.find((o) => o.label.trim().toLowerCase().startsWith(prefix));
    if (hit) setActive(hit.index);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLSelectElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      // Letters while closed: the native select's own type-ahead changes the value (fires change).
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        return move(1);
      case "ArrowUp":
        e.preventDefault();
        return move(-1);
      case "Home":
        e.preventDefault();
        return move("home");
      case "End":
        e.preventDefault();
        return move("end");
      case "Enter":
      case " ":
        e.preventDefault();
        if (active >= 0) pick(active);
        else close();
        return;
      case "Escape":
        e.preventDefault();
        e.stopPropagation(); // keep a surrounding dialog open
        return close();
      case "Tab":
        return close();
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          typeAhead(e.key);
        }
    }
  };

  const onTriggerMouseDown = (e: MouseEvent) => {
    // Keep focus on the native select.
    e.preventDefault();
    if (snap.disabled) return;
    selectRef.current?.focus();
    if (open) close();
    else openList();
  };

  const activeLabel = snap.items.find((i) => i.kind === "option" && i.index === active)?.label ?? "";

  return (
    <div ref={wrapRef} className={`relative w-full ${className}`}>
      <select
        ref={setRefs}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid && props.id ? `${props.id}-error` : undefined}
        className="peer sr-only"
        onKeyDown={handleKeyDown}
        {...props}
        onBlur={(e) => {
          if (open) close();
          props.onBlur?.(e);
        }}
      >
        {children}
      </select>
      <div
        aria-hidden
        tabIndex={-1}
        data-select-trigger=""
        data-label={snap.label}
        data-open={open || undefined}
        onMouseDown={onTriggerMouseDown}
        className={[
          controlClass(invalid),
          "flex items-center pr-9 select-none",
          "before:min-w-0 before:truncate before:content-[attr(data-label)]",
          "peer-focus:outline-2 peer-focus:-outline-offset-1",
          invalid ? "peer-focus:outline-critical" : "peer-focus:outline-primary",
          snap.disabled ? "cursor-not-allowed bg-surface-sunken text-ink-muted" : "cursor-pointer",
        ].join(" ")}
      />
      <ChevronDown
        size={16}
        aria-hidden
        className={`pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-muted motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
      />
      <span className="sr-only" aria-live="polite">
        {open ? activeLabel : ""}
      </span>
      <AnimatePresence>
        {open && (
          <motion.div
            aria-hidden
            data-select-popover=""
            initial={reduced ? false : { opacity: 0, y: placement === "down" ? -4 : 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: placement === "down" ? -4 : 4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: EASE_OUT }}
            style={floatStyle}
            className={[
              "absolute left-0 z-50 flex w-max min-w-full max-w-[min(28rem,90vw)] flex-col overflow-hidden rounded-md border border-border bg-surface shadow-overlay",
              placement === "down" ? "top-full mt-1 origin-top" : "bottom-full mb-1 origin-bottom",
            ].join(" ")}
          >
            <ul ref={listRef} role="listbox" className="max-h-72 min-h-0 overflow-y-auto py-1">
              {snap.items.map((item) =>
                item.kind === "group" ? (
                  <li key={item.key} role="presentation" className="px-3 pt-2 pb-1 text-caption font-medium text-ink-muted">
                    {item.label}
                  </li>
                ) : (
                  <li
                    key={item.key}
                    role="option"
                    data-index={item.index}
                    aria-selected={item.index === snap.selectedIndex}
                    aria-disabled={item.disabled || undefined}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => {
                      if (!item.disabled) setActive(item.index);
                    }}
                    onClick={() => pick(item.index)}
                    className={[
                      "flex items-center gap-2 px-3 py-2 text-body",
                      item.index === active ? "bg-primary-soft" : "",
                      item.index === snap.selectedIndex ? "font-medium" : "",
                      item.disabled ? "cursor-not-allowed text-ink-muted opacity-60" : "cursor-pointer text-ink",
                    ].join(" ")}
                  >
                    <Check size={16} aria-hidden className={`shrink-0 text-primary ${item.index === snap.selectedIndex ? "" : "invisible"}`} />
                    <span className="whitespace-nowrap">{item.label || " "}</span>
                  </li>
                ),
              )}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
