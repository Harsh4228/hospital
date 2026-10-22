"use client";

import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ApiError } from "@/shared/lib/api-client";

function makeQueryClient() {
  const client: QueryClient = new QueryClient({
    // Someone else saved the record first: reload what is on screen, so the next try starts
    // from their version. The form still shows the API message saying so.
    mutationCache: new MutationCache({
      onError: (error) => {
        if (error instanceof ApiError && error.code === "STALE_RECORD") void client.invalidateQueries();
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Retrying a 4xx never helps; retry network hiccups and 5xx once.
        retry: (failureCount, error) => !(error instanceof ApiError && error.status < 500) && failureCount < 1,
      },
    },
  });
  return client;
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
