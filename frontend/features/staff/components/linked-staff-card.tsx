"use client";

import Link from "next/link";
import { Card } from "@/shared/components/card";
import { PanelLoader } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { useStaffList } from "../hooks/use-staff";
import { STAFF_TYPE_LABELS } from "../types";

// On a login account's page: the staff profile of the person who uses it, if any.
export function LinkedStaffCard({ userId }: { userId: string }) {
  const canRead = usePermission("staff.read");
  const staff = useStaffList({ page: 1, pageSize: 1, userId });
  const showLoading = useMinimumLoading(staff.isPending);
  if (!canRead) return null;
  const s = staff.data?.data[0];

  return (
    <Card title="Staff profile" description="The person who uses this login.">
      {showLoading || staff.isPending ? (
        <PanelLoader label="Loading staff profile" />
      ) : s ? (
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/staff/${s.id}`} className="font-semibold text-primary hover:underline">
            {s.fullName}
          </Link>
          <span className="text-ink-muted">
            {STAFF_TYPE_LABELS[s.staffType]}
            {s.department?.name && ` · ${s.department.name}`}
          </span>
          {!s.isActive && <StatusPill tone="neutral">Inactive staff</StatusPill>}
        </div>
      ) : (
        <p className="text-ink-muted">Not linked to a staff profile. Link it from the staff member&apos;s page (Edit profile → Login account).</p>
      )}
    </Card>
  );
}
