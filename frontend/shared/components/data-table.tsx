import type { ReactNode } from "react";

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  // Numbers, IDs and times to compare are mono and right-aligned.
  numeric?: boolean;
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  emptyMessage?: string;
  caption?: string;
}

// Hospital DataTable: sunken header, hairline rows, no zebra, scrolls inside its own box.
export function DataTable<T>({ columns, rows, rowKey, loading, emptyMessage = "Nothing to show.", caption }: DataTableProps<T>) {
  const message = loading ? "Loading…" : rows?.length === 0 ? emptyMessage : null;
  return (
    <div className="overflow-x-auto rounded-sm border border-border bg-surface">
      <table className="w-full border-collapse text-[14px] leading-5">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`whitespace-nowrap border-b border-border bg-surface-sunken px-3 py-2 text-label font-medium text-ink-muted ${col.numeric ? "text-right" : "text-left"}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {message ? (
            <tr>
              <td colSpan={columns.length} className="p-6 text-center text-ink-muted">
                {message}
              </td>
            </tr>
          ) : (
            rows?.map((row) => (
              <tr key={rowKey(row)} className="border-b border-border last:border-b-0">
                {columns.map((col) => (
                  <td key={col.key} className={`p-3 align-middle ${col.numeric ? "text-right font-mono" : ""} ${col.className ?? ""}`}>
                    {col.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
