"use client";

import { PackageSearch } from "lucide-react";
import { CountUp } from "@/shared/components/count-up";
import { StatCard } from "@/shared/components/stat-card";
import { usePermission } from "@/shared/hooks/use-permission";
import { useItems } from "../hooks/use-inventory";

// Staff home card: how many store items are at or below their reorder level.
function LowStockCount() {
  const items = useItems({ page: 1, pageSize: 1, isActive: true, lowStock: true });
  const total = items.data?.meta.total;
  return (
    <StatCard
      label="Low stock"
      icon={PackageSearch}
      href="/inventory/items"
      loading={items.isPending}
      value={items.data ? <CountUp value={items.data.meta.total} /> : "—"}
      meta={total === 0 ? "Everything above its reorder level" : "Store items to reorder"}
    />
  );
}

export function LowStockStat() {
  return usePermission("inventory.read") ? <LowStockCount /> : null;
}
