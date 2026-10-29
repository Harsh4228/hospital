"use client";

import { Stethoscope } from "lucide-react";
import { CountUp } from "@/shared/components/count-up";
import { StatCard } from "@/shared/components/stat-card";
import { usePermission } from "@/shared/hooks/use-permission";
import { useStaffList } from "../hooks/use-staff";

// Home page card: how many staff are active. Only for roles that can read staff.
function StaffCount() {
  const staff = useStaffList({ page: 1, pageSize: 1, isActive: true });
  return (
    <StatCard
      label="Active staff"
      icon={Stethoscope}
      href="/staff"
      loading={staff.isPending}
      value={staff.data ? <CountUp value={staff.data.meta.total} /> : "—"}
      meta="Doctors, nurses and others"
    />
  );
}

export function StaffCountStat() {
  return usePermission("staff.read") ? <StaffCount /> : null;
}
