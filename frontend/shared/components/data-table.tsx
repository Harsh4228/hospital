"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { HealingLoader } from "./healing-loader";
import { Pagination } from "./pagination";
import { Skeleton } from "./skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";

// DataTable: the one table component for every list in the app. Everything is set through props:
//
//   <DataTable
//     caption="Patients"
//     columns={columns}                      what to show; `sortKey` makes a column sortable
//     rows={query.data?.data}
//     rowKey={(p) => p.id}
//     loading={query.isPending}              placeholder rows and the HealingLoader
//     busy={query.isPlaceholderData}         loading bar while the next page or search loads
//     error={query.error?.message}           shown in place of the rows
//     emptyMessage="No patients yet."
//     toolbar={<SearchInput ... />}          search and filters above the table
//     sort={list.sort} onSortChange={list.setSort}   sorting done by the API (paginated lists)
//     actions={(p) => <Button ...>Edit</Button>}     buttons in the last column
//     rowHref={(p) => `/patients/${p.id}`}   the whole row opens this page
//     pagination={{ ...query.data.meta, onPageChange: list.setPage }}
//   />
//
// Without `onSortChange`, sortable columns sort the rows on screen (`sortValue`), which is only
// right for lists that are never paginated (taxes, documents). Paginated lists sort on the API.
// `useListState` (shared/hooks) holds page, search, filters and sort for a paginated list.

export type SortDirection = "asc" | "desc";

export interface SortState {
  key: string;
  direction: SortDirection;
}

// The API's sort parameter: "name" for A to Z, "-name" for Z to A.
export function toSortParam(sort: SortState | null | undefined) {
  return sort ? `${sort.direction === "desc" ? "-" : ""}${sort.key}` : undefined;
}

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  // Numbers, IDs and times to compare are mono and right-aligned.
  numeric?: boolean;
  className?: string;
  // Makes the column sortable. For API sorting, the name the API accepts ("fullName").
  sortKey?: string;
  // For sorting rows on screen (lists without onSortChange): the value to compare.
  sortValue?: (row: T) => string | number | null | undefined;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  caption?: string;
  loading?: boolean;
  // Older rows are still showing while a new page or search loads (keepPreviousData).
  busy?: boolean;
  error?: ReactNode;
  emptyMessage?: string;
  toolbar?: ReactNode;
  sort?: SortState | null;
  onSortChange?: (sort: SortState | null) => void;
  actions?: (row: T) => ReactNode;
  actionsHeader?: string;
  rowHref?: (row: T) => string;
  pagination?: { page: number; pageSize: number; total: number; onPageChange: (page: number) => void };
}

const SKELETON_ROWS = 5;

// A click on a link, button or field inside a row does its own thing, not the row's.
const INTERACTIVE = "a, button, input, select, textarea, label, summary";

// Click order: A to Z, then Z to A, then back to the list's usual order.
function nextSort(current: SortState | null | undefined, key: string): SortState | null {
  if (current?.key !== key) return { key, direction: "asc" };
  return current.direction === "asc" ? { key, direction: "desc" } : null;
}

function compare(a: string | number | null | undefined, b: string | number | null | undefined) {
  if (a == null || a === "") return b == null || b === "" ? 0 : 1; // empty values last
  if (b == null || b === "") return -1;
  return typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "en-IN", { numeric: true, sensitivity: "base" });
}

function SortIcon({ direction }: { direction: SortDirection | null }) {
  const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowUpDown;
  return <Icon size={14} aria-hidden className={direction ? "text-primary" : "opacity-50 group-hover:opacity-100"} />;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  loading,
  busy,
  error,
  emptyMessage = "Nothing to show.",
  toolbar,
  sort,
  onSortChange,
  actions,
  actionsHeader = "Actions",
  rowHref,
  pagination,
}: DataTableProps<T>) {
  const router = useRouter();
  // The loader stays at least LOADER_MIN_MS once shown.
  loading = useMinimumLoading(loading);
  const serverSort = Boolean(onSortChange);
  const [localSort, setLocalSort] = useState<SortState | null>(null);
  const activeSort = serverSort ? (sort ?? null) : localSort;
  const changeSort = (key: string) => {
    const next = nextSort(activeSort, key);
    if (serverSort) onSortChange?.(next);
    else setLocalSort(next);
  };

  // Lists sorted on screen: sort a copy, never the caller's array.
  const shownRows = useMemo(() => {
    if (serverSort || !localSort || !rows) return rows;
    const column = columns.find((c) => c.sortKey === localSort.key);
    if (!column?.sortValue) return rows;
    const sign = localSort.direction === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => sign * compare(column.sortValue!(a), column.sortValue!(b)));
  }, [serverSort, localSort, rows, columns]);

  const allColumns: Column<T>[] = actions
    ? [...columns, { key: "__actions", header: <span className="sr-only">{actionsHeader}</span>, cell: actions, className: "w-px whitespace-nowrap text-right" }]
    : columns;
  const empty = !loading && !error && shownRows?.length === 0;

  const openRow = (event: MouseEvent<HTMLTableRowElement>, row: T) => {
    if (!rowHref || (event.target as HTMLElement).closest(INTERACTIVE)) return;
    // Selecting text in a row should not open it.
    if (window.getSelection()?.toString()) return;
    router.push(rowHref(row));
  };

  return (
    <div className="flex flex-col gap-3">
      {toolbar && <div className="flex flex-wrap items-end gap-2">{toolbar}</div>}

      <div className="relative overflow-x-auto rounded-sm border border-border bg-surface" aria-busy={loading || busy || undefined}>
        {busy && (
          <span aria-hidden className="absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden">
            <span className="block h-full w-1/3 animate-[table-busy_1s_ease-in-out_infinite] bg-primary motion-reduce:w-full motion-reduce:animate-none" />
          </span>
        )}
        <table className={`w-full border-collapse text-[14px] leading-5 transition-opacity ${busy ? "opacity-60" : ""}`}>
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {allColumns.map((col) => {
                const direction = col.sortKey && activeSort?.key === col.sortKey ? activeSort.direction : null;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={col.sortKey ? (direction === "asc" ? "ascending" : direction === "desc" ? "descending" : "none") : undefined}
                    className={`whitespace-nowrap border-b border-border bg-surface-sunken px-3 py-2 text-label font-medium text-ink-muted ${col.numeric ? "text-right" : "text-left"}`}
                  >
                    {col.sortKey ? (
                      <button
                        type="button"
                        onClick={() => changeSort(col.sortKey!)}
                        className={`group -mx-1 inline-flex items-center gap-1 rounded-sm px-1 hover:text-ink ${direction ? "text-ink" : ""}`}
                      >
                        {col.header}
                        <SortIcon direction={direction} />
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              // Placeholder rows keep the table's shape, so the page does not jump when data arrives.
              Array.from({ length: SKELETON_ROWS }, (_, i) => (
                <tr key={i} className="border-b border-border last:border-b-0">
                  {allColumns.map((col) => (
                    <td key={col.key} className="p-3">
                      <Skeleton className={`h-4 ${col.numeric ? "ml-auto w-16" : "w-3/4 max-w-40"}`} />
                    </td>
                  ))}
                </tr>
              ))
            ) : error ? (
              <tr>
                <td colSpan={allColumns.length} role="alert" className="p-6 text-center font-medium text-critical">
                  {error}
                </td>
              </tr>
            ) : empty ? (
              <tr>
                <td colSpan={allColumns.length} className="p-6 text-center text-ink-muted">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              // New rows (a new page, search or first load) rise in one after another; rows
              // already on screen keep their key and do not move.
              shownRows?.map((row, i) => (
                <tr
                  key={rowKey(row)}
                  onClick={rowHref ? (event) => openRow(event, row) : undefined}
                  className={`border-b border-border last:border-b-0 motion-safe:animate-[rise-in_260ms_cubic-bezier(0.2,0.8,0.2,1)_both] ${
                    rowHref ? "cursor-pointer transition-colors hover:bg-primary-soft/50" : ""
                  }`}
                  style={{ animationDelay: `${Math.min(i, 10) * 25}ms` }}
                >
                  {allColumns.map((col) => (
                    <td key={col.key} className={`p-3 align-middle ${col.numeric ? "text-right font-mono" : ""} ${col.className ?? ""}`}>
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
        {loading && (
          <div className="pointer-events-none absolute inset-x-0 top-9 bottom-0 grid place-items-center">
            <HealingLoader size="sm" />
          </div>
        )}
      </div>

      {pagination && pagination.total > 0 && <Pagination {...pagination} />}
    </div>
  );
}
