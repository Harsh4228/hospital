import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The setup file replaces this hook for other tests; this one checks the real hook.
const { useMinimumLoading } = await vi.importActual<typeof import("./use-minimum-loading")>("./use-minimum-loading");

describe("useMinimumLoading", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps a loader up for the minimum time once it has shown", () => {
    const { result, rerender } = renderHook(({ loading }) => useMinimumLoading(loading, 1000), { initialProps: { loading: true } });
    rerender({ loading: false });
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current).toBe(false);
  });

  it("never shows a loader for data that is already there", () => {
    const { result } = renderHook(() => useMinimumLoading(false, 1000));
    expect(result.current).toBe(false);
  });
});
