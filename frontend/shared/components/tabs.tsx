"use client";

import { LayoutGroup, motion } from "motion/react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { EASE_OUT, SPRING } from "@/shared/lib/motion";

export interface TabItem<K extends string> {
  key: K;
  label: string;
  content: ReactNode;
}

interface TabsProps<K extends string> {
  label: string;
  tabs: TabItem<K>[];
  active: K;
  onChange: (key: K) => void;
}

// Accessible tabs (arrow keys move between them). Only the active panel is rendered.
// The underline glides to the chosen tab, and the panel slides in from the side you moved to.
export function Tabs<K extends string>({ label, tabs, active, onChange }: TabsProps<K>) {
  const id = useId();
  // 1: moved right, -1: moved left. Set by our own handlers, the only way the tab changes here.
  const [direction, setDirection] = useState(1);
  const index = Math.max(0, tabs.findIndex((t) => t.key === active));
  const current = tabs[index]!;

  const select = (key: K) => {
    setDirection(tabs.findIndex((t) => t.key === key) >= index ? 1 : -1);
    onChange(key);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = tabs[(index + step + tabs.length) % tabs.length]!;
    select(next.key);
    document.getElementById(`${id}-tab-${next.key}`)?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      <LayoutGroup id={id}>
        <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border">
          {tabs.map((tab) => {
            const selected = tab.key === current.key;
            return (
              <button
                key={tab.key}
                id={`${id}-tab-${tab.key}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${id}-panel`}
                tabIndex={selected ? 0 : -1}
                onKeyDown={onKeyDown}
                onClick={() => select(tab.key)}
                className={`relative whitespace-nowrap px-3 py-2 text-[14px] transition-colors ${selected ? "font-semibold text-primary" : "text-ink-muted hover:text-ink"}`}
              >
                {tab.label}
                {selected && <motion.span layoutId="tab-underline" transition={SPRING} aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 rounded-pill bg-primary" />}
              </button>
            );
          })}
        </div>
      </LayoutGroup>
      <motion.div
        key={current.key}
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${current.key}`}
        initial={{ opacity: 0, x: direction * 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.3, ease: EASE_OUT }}
      >
        {current.content}
      </motion.div>
    </div>
  );
}
