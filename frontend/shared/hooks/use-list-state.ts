"use client";

import { useState } from "react";
import { toSortParam, type SortState } from "@/shared/components/data-table";
import { useDebouncedValue } from "./use-debounced-value";

// useListState: everything a paginated list page keeps track of (page, search, filters, sort),
// in one place. Changing the search, a filter or the sort goes back to page 1.
//
//   const list = useListState({ filters: { kind: "" } });
//   const departments = useDepartments({ ...list.query, kind: list.filters.kind || undefined });
//   <SearchInput value={list.search} onChange={list.setSearch} ... />
//   <DataTable sort={list.sort} onSortChange={list.setSort}
//              pagination={departments.data && { ...departments.data.meta, onPageChange: list.setPage }} ... />
export function useListState<F extends Record<string, string> = Record<string, never>>({
  pageSize = 25,
  filters: initialFilters = {} as F,
  sort: initialSort = null,
}: { pageSize?: number; filters?: F; sort?: SortState | null } = {}) {
  const [page, setPage] = useState(1);
  const [search, setSearchValue] = useState("");
  const [filters, setFilters] = useState<F>(initialFilters);
  const [sort, setSortValue] = useState<SortState | null>(initialSort);
  const debouncedSearch = useDebouncedValue(search.trim());

  return {
    page,
    setPage,
    search,
    setSearch: (value: string) => {
      setSearchValue(value);
      setPage(1);
    },
    // The search actually sent to the API (trimmed, after typing pauses).
    debouncedSearch,
    filters,
    setFilter: <K extends keyof F>(name: K, value: F[K]) => {
      setFilters((current) => ({ ...current, [name]: value }));
      setPage(1);
    },
    sort,
    setSort: (next: SortState | null) => {
      setSortValue(next);
      setPage(1);
    },
    // Page, size, search and sort, ready to spread into a list hook's query.
    query: { page, pageSize, search: debouncedSearch || undefined, sort: toSortParam(sort) },
  };
}
