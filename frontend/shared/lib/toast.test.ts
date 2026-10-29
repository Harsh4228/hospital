import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dismissToast, toast, TOAST_VISIBLE_MS, useToasts } from "./toast";

describe("toast", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    // Clears toasts left by a test, so the next one starts empty.
    act(() => vi.runOnlyPendingTimers());
    vi.useRealTimers();
  });

  it("shows a toast and hides it after a few seconds", () => {
    const { result } = renderHook(() => useToasts());
    act(() => toast("Vitals saved"));
    expect(result.current.map((t) => t.message)).toEqual(["Vitals saved"]);
    expect(result.current[0]!.tone).toBe("success");

    act(() => vi.advanceTimersByTime(TOAST_VISIBLE_MS));
    expect(result.current).toEqual([]);
  });

  it("keeps only the latest three", () => {
    const { result } = renderHook(() => useToasts());
    act(() => ["One", "Two", "Three", "Four"].forEach((m) => toast(m, "info")));
    expect(result.current.map((t) => t.message)).toEqual(["Two", "Three", "Four"]);
  });

  it("can be dismissed early", () => {
    const { result } = renderHook(() => useToasts());
    act(() => toast("Bill saved"));
    act(() => dismissToast(result.current[0]!.id));
    expect(result.current).toEqual([]);
  });
});
