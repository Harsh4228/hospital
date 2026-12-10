"use client";

import { KeyRound, Pencil } from "lucide-react";
import { UserDetailPage } from "@/features/auth";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { formatDay, formatPhone } from "@/shared/lib/format";
import { useStaffMember } from "../hooks/use-staff";
import { STAFF_TYPE_LABELS } from "../types";
import { CreateLoginDialog } from "./create-login-dialog";
import { StaffFeesCard } from "./staff-fees-card";
import { StaffFormDialog } from "./staff-form-dialog";
import { StaffLeaveCard } from "./staff-leave-card";
import { StaffScheduleCard } from "./staff-schedule-card";
import { StaffStatusDialog } from "./staff-status-dialog";
import { BackButton } from "@/shared/components/back-button";

export function StaffProfilePage({ staffId }: { staffId: string }) {
  const staff = useStaffMember(staffId);
  const showLoading = useMinimumLoading(staff.isPending);
  const canManage = usePermission("staff.manage");
  const canSchedule = usePermission("staff.schedules.manage");
  const canCreateLogin = usePermission("users.create");
  const canSeeUsers = usePermission("users.read");
  const [editing, setEditing] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  const [creatingLogin, setCreatingLogin] = useState(false);

  if (showLoading || staff.isPending) return <PageSkeleton />;
  if (staff.isError) {
    const missing = staff.error instanceof ApiError && staff.error.status === 404;
    return <Alert tone={missing ? "warning" : "critical"} title={missing ? "Staff member not found" : "Could not load"}>{staff.error.message}</Alert>;
  }
  const s = staff.data;
  const isDoctor = s.staffType === "DOCTOR";

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <BackButton fallback="/dashboard" className="-ml-2" />
        <h1 className="text-page-title">{s.fullName}</h1>
        <span className="text-ink-muted">
          {STAFF_TYPE_LABELS[s.staffType]}
          {s.specialty && ` · ${s.specialty}`}
          {s.department?.name && ` · ${s.department.name}`}
        </span>
        {!s.isActive && <StatusPill tone="neutral">Inactive</StatusPill>}
        {canManage && (
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil size={16} aria-hidden /> Edit profile
            </Button>
            <Button variant="ghost" onClick={() => setChangingStatus(true)}>
              {s.isActive ? "Mark inactive" : "Mark active"}
            </Button>
          </div>
        )}
      </div>
      {s.isActive && s.user && !s.user.isActive && (
        <Alert tone="warning" title="Their login is deactivated">
          {s.fullName} is active staff but cannot log in. Reactivate the login under Login and access below if they still need Hospital.
        </Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Profile">
          <DetailList>
            <DetailRow label="Employee number">{s.staffCode && <span className="font-mono">{s.staffCode}</span>}</DetailRow>
            <DetailRow label="Designation">{s.designation}</DetailRow>
            <DetailRow label="Qualifications">{s.qualifications}</DetailRow>
            <DetailRow label="Council reg. no.">{s.registrationNumber && <span className="font-mono">{s.registrationNumber}</span>}</DetailRow>
            <DetailRow label="ABDM HPR ID">{s.hprId && <span className="font-mono">{s.hprId.replace(/^(\d{2})(\d{4})(\d{4})(\d{4})$/, "$1-$2-$3-$4")}</span>}</DetailRow>
            <DetailRow label="Phone">{s.phone && <span className="font-mono">{formatPhone(s.phone)}</span>}</DetailRow>
            <DetailRow label="Email">{s.email}</DetailRow>
            <DetailRow label="Joined on">{s.joinedOn && formatDay(s.joinedOn)}</DetailRow>
            <DetailRow label="Login account">
              {s.user ? (
                <span className="flex flex-wrap items-center gap-2">
                  {s.user.email}
                  <span className="text-ink-muted">({s.user.roles.join(", ")})</span>
                  {!s.user.isActive && <StatusPill tone="neutral">Deactivated</StatusPill>}
                </span>
              ) : canManage && canCreateLogin && s.isActive ? (
                <Button variant="secondary" size="sm" onClick={() => setCreatingLogin(true)}>
                  <KeyRound size={16} aria-hidden /> Create login
                </Button>
              ) : (
                <span className="text-ink-muted">No login</span>
              )}
            </DetailRow>
          </DetailList>
        </Card>
        {isDoctor ? (
          <StaffFeesCard staff={s} canEdit={canManage} />
        ) : (
          <Card title="Consultation fees and schedule">
            <p className="text-ink-muted">Fees and the OPD schedule are for doctors. Duty rosters for other staff come later.</p>
          </Card>
        )}
        {isDoctor && <StaffScheduleCard staff={s} canEdit={canSchedule} />}
        <StaffLeaveCard staff={s} canEdit={canSchedule} />
      </div>

      {/* One place for the person: the login, roles, password and sessions sit on the same page. */}
      {s.user && canSeeUsers && <UserDetailPage userId={s.user.id} embedded />}

      {canManage && <StaffFormDialog staff={s} open={editing} onClose={() => setEditing(false)} />}
      {canManage && <StaffStatusDialog staff={s} open={changingStatus} onClose={() => setChangingStatus(false)} />}
      {/* Stays mounted after the login exists, to show the generated password once. */}
      {canManage && canCreateLogin && (creatingLogin || !s.user) && (
        <CreateLoginDialog staff={s} open={creatingLogin} onClose={() => setCreatingLogin(false)} />
      )}
    </>
  );
}
