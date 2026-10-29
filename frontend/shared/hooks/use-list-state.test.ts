import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useListState } from "./use-list-state";

describe("useListState", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("starts on page 1 with the given filters and sort", () => {
    const { result } = renderHook(() => useListState({ filters: { status: "true" }, sort: { key: "name", direction: "desc" } }));
    expect(result.current.query).toEqual({ page: 1, pageSize: 25, search: undefined, sort: "-name" });
    expect(result.current.filters).toEqual({ status: "true" });
  });

  it("goes back to page 1 when the search, a filter or the sort changes", () => {
    const { result } = renderHook(() => useListState({ filters: { status: "" } }));
    const backToFirstPage = (change: () => void) => {
      act(() => result.current.setPage(3));
      act(change);
      expect(result.current.page).toBe(1);
    };
    backToFirstPage(() => result.current.setSearch("gauze"));
    backToFirstPage(() => result.current.setFilter("status", "false"));
    backToFirstPage(() => result.current.setSort({ key: "code", direction: "asc" }));
    expect(result.current.query.sort).toBe("code");
  });

  it("sends the search only after typing pauses, trimmed", () => {
    const { result } = renderHook(() => useListState());
    act(() => result.current.setSearch("  gauze "));
    expect(result.current.query.search).toBeUndefined();
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.query.search).toBe("gauze");
  });
});
