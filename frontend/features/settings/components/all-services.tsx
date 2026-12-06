"use client";

import { useQueries } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { settingsApi } from "../api/settings-api";
import { settingsKeys, useServices } from "../hooks/use-settings";
import type { Service } from "../types";

const PAGE = 100;

// The whole service master (every page), for screens that price every service, such as a
// billing tariff. Passed to the child through a render function, so the child's feature needs
// no import from settings.
export function AllServices({ children }: { children: (services: Service[] | undefined, loading: boolean) => ReactNode }) {
  const first = useServices({ page: 1, pageSize: PAGE, sort: "name" });
  const total = first.data?.meta.total ?? 0;
  const pages = Math.max(0, Math.ceil(total / PAGE) - 1);
  const rest = useQueries({
    queries: Array.from({ length: pages }, (_, i) => ({
      queryKey: settingsKeys.serviceList({ page: i + 2, pageSize: PAGE, sort: "name" }),
      queryFn: () => settingsApi.listServices({ page: i + 2, pageSize: PAGE, sort: "name" }),
    })),
  });
  const loading = first.isPending || rest.some((q) => q.isPending);
  const services = first.data ? [...first.data.data, ...rest.flatMap((q) => q.data?.data ?? [])] : undefined;
  return <>{children(loading ? undefined : services, loading)}</>;
}
