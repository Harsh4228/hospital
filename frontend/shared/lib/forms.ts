import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiError } from "./api-client";

// Puts the API's field errors next to the matching inputs. Returns the message to show at the
// top of the form for anything that is not about one field.
export function applyApiErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: readonly string[]): string | null {
  if (!(error instanceof ApiError)) return "Something went wrong. Try again.";
  const fieldErrors = error.fieldErrors();
  let matched = false;
  for (const [path, message] of Object.entries(fieldErrors)) {
    if (fields.includes(path)) {
      setError(path as Path<T>, { message });
      matched = true;
    }
  }
  if (error.code === "CONFLICT") return "A record with the same code or name already exists.";
  return matched && error.code === "VALIDATION_ERROR" ? null : error.message;
}
