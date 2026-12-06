"use client";

import { useId, useState } from "react";

// A single-series bar chart for a short list or a daily series, with its text alternative: a
// summary for screen readers (role="img" with a label), a value on hover or focus of each bar,
// and a "Show as table" list with every value. Single hue (`primary`), so no legend is needed:
// the title names the series. Bars that are not available are drawn as an empty outline with
// the words "Not available" in the tooltip and the table.
export interface BarDatum {
  label: string;
  value: number | null;
}

export function BarChart({ title, data, format, summary }: { title: string; data: BarDatum[]; format: (value: number) => string; summary: string }) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value ?? 0));
  const shown = active !== null ? data[active] : null;
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-label font-semibold">{title}</span>
        <span className="font-mono text-caption text-ink-muted" aria-live="polite">
          {shown ? `${shown.label}: ${shown.value === null ? "Not available" : format(shown.value)}` : " "}
        </span>
      </figcaption>
      <div role="img" aria-label={`${title}. ${summary}`} className="flex h-40 items-end gap-0.5 border-b border-border-strong">
        {data.map((d, i) => (
          <button
            key={`${d.label}-${i}`}
            type="button"
            aria-hidden
            tabIndex={-1}
            title={`${d.label}: ${d.value === null ? "Not available" : format(d.value)}`}
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
            className="flex h-full min-w-0 flex-1 items-end"
          >
            <span
              className={`block w-full rounded-t-sm ${d.value === null ? "h-full border border-dashed border-border" : active === i ? "bg-primary-hover" : "bg-primary"}`}
              style={d.value === null ? undefined : { height: `${Math.max(d.value > 0 ? 2 : 0, (d.value / max) * 100)}%` }}
            />
          </button>
        ))}
      </div>
      <div className="flex justify-between text-caption text-ink-muted">
        <span>{data[0]?.label}</span>
        <span>{data.length > 1 ? data[data.length - 1]?.label : ""}</span>
      </div>
      <details>
        <summary className="cursor-pointer text-label text-primary" aria-controls={id}>
          Show as table
        </summary>
        <table id={id} className="mt-2 w-full text-label">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="text-left text-ink-muted">
              <th scope="col" className="py-1 font-semibold">
                Day
              </th>
              <th scope="col" className="py-1 text-right font-semibold">
                Value
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) => (
              <tr key={`${d.label}-${i}`} className="border-t border-border">
                <td className="py-1">{d.label}</td>
                <td className="py-1 text-right font-mono">{d.value === null ? "Not available" : format(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
