"use client";

import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ApiError } from "@/shared/lib/api-client";
import type { MutationMeta } from "@/shared/lib/query-policy";

// Freshness per kind of data lives in shared/lib/query-policy.ts; these are the defaults for
// anything that does not say (a "record": 30 s, refetched after changes).
function makeQueryClient() {
  const client: QueryClient = new QueryClient({
    // Someone else saved the record first: reload what the mutation touches (its meta.invalidates),
    // so the next try starts from their version. Mutations that say nothing reload the whole cache,
    // as before. The form still shows the API message.
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) => {
        if (!(error instanceof ApiError && error.code === "STALE_RECORD")) return;
        const keys = (mutation.meta as MutationMeta | undefined)?.invalidates;
        if (keys?.length) for (const queryKey of keys) void client.invalidateQueries({ queryKey });
        else void client.invalidateQueries();
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        // Retrying a 4xx never helps; retry network hiccups and 5xx once.
        retry: (failureCount, error) => !(error instanceof ApiError && error.status < 500) && failureCount < 1,
      },
      mutations: {
        // A failed save is shown to the user; retrying it silently could double a payment.
        retry: false,
      },
    },
  });
  return client;
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
