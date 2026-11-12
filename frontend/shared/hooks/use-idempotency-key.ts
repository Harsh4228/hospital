"use client";

import { useCallback, useMemo, useRef } from "react";

// An Idempotency-Key for create requests. An identical retry (after a timeout or a lost
// response) reuses the key, so the API replays the first result instead of creating a second
// patient or user. A changed request, or any request after a success, gets a new key.
//
//   const idem = useIdempotencyKey();
//   useMutation({ mutationFn: (body) => api.create(body, idem.keyFor(body)), onSuccess: () => idem.reset() })
export function useIdempotencyKey() {
  const last = useRef<{ fingerprint: string; key: string } | null>(null);
  const keyFor = useCallback((request: unknown) => {
    const fingerprint = fingerprintOf(request);
    if (last.current?.fingerprint !== fingerprint) last.current = { fingerprint, key: crypto.randomUUID() };
    return last.current.key;
  }, []);
  const reset = useCallback(() => {
    last.current = null;
  }, []);
  return useMemo(() => ({ keyFor, reset }), [keyFor, reset]);
}

function fingerprintOf(request: unknown): string {
  if (request === undefined) return "";
  // A file stands in for itself by name, size and date; the bytes would be too slow to hash.
  return (
    JSON.stringify(request, (_key, value) =>
      typeof File !== "undefined" && value instanceof File ? { name: value.name, size: value.size, modified: value.lastModified } : value,
    ) ?? ""
  );
}
