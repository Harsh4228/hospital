import { describe, expect, it, vi } from "vitest";
import { ApiError } from "./api-client";
import { applyApiErrors } from "./forms";

const validation = (details: unknown) => new ApiError(400, { code: "VALIDATION_ERROR", message: "Check the highlighted fields.", details });

describe("applyApiErrors", () => {
  it("puts field errors next to their fields and shows nothing at the top", () => {
    const setError = vi.fn();
    const top = applyApiErrors(validation([{ path: "code", message: "Too long" }]), setError, ["code", "name"]);
    expect(setError).toHaveBeenCalledWith("code", { message: "Too long" });
    expect(top).toBeNull();
  });

  it("shows the message at the top when no error matches a field on the form", () => {
    const setError = vi.fn();
    const top = applyApiErrors(validation([{ path: "lines.0.itemId", message: "Unknown item" }]), setError, ["code"]);
    expect(setError).not.toHaveBeenCalled();
    expect(top).toBe("Check the highlighted fields.");
  });

  it("explains duplicates in plain words", () => {
    const top = applyApiErrors(new ApiError(409, { code: "CONFLICT", message: "Unique constraint", details: null }), vi.fn(), []);
    expect(top).toBe("A record with the same code or name already exists.");
  });

  it("falls back to a general message for errors that are not from the API", () => {
    expect(applyApiErrors(new TypeError("Failed to fetch"), vi.fn(), [])).toBe("Something went wrong. Try again.");
  });
});
