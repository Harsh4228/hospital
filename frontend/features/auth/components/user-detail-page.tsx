"use client";

import { KeyRound, LockOpen, LogOut, Pencil } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { ConfirmDialog } from "@/shared/components/confirm-dialog";
import { PageSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { roleNames } from "../types";
import { useEndAllUserSessions, useEndUserSession, useUnlockUser, useUpdateUser, useUser, useUserSessions } from "../hooks/use-auth";
import { ResetPasswordDialog } from "./reset-password-dialog";
import { SessionsList } from "./sessions-list";
import { UserFormDialog } from "./user-form-dialog";
import { UserStatus } from "./user-status";
import { BackButton } from "@/shared/components/back-button";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[160px_1fr] gap-2 border-b border-border py-2 last:border-b-0">
      <dt className="text-label text-ink-muted">{label}</dt>
      <dd>{children || <span className="text-ink-muted">—</span>}</dd>
    </div>
  );
}

interface UserDetailPageProps {
  userId: string;
  // Filled in by the page from other features: the linked staff profile and recent activity.
  linkedStaff?: ReactNode;
  activity?: ReactNode;
  // Inside a staff profile: no page title or Back button, the actions sit in a bar above the cards.
  embedded?: boolean;
}

// One login account: who it is, its state, where it is logged in, and every admin action.
export function UserDetailPage({ userId, linkedStaff, activity, embedded = false }: UserDetailPageProps) {
  const { hospital, userId: myId } = useSessionInfo();
  const user = useUser(userId);
  const showLoading = useMinimumLoading(user.isPending);
  const canUpdate = usePermission("users.update");
  const canDeactivate = usePermission("users.deactivate");
  const canReset = usePermission("users.reset_password");
  const canManageSessions = usePermission("users.sessions.manage");

  const sessions = useUserSessions(userId, canManageSessions);
  const endSession = useEndUserSession(userId);
  const endAll = useEndAllUserSessions(userId);
  const unlock = useUnlockUser();
  const update = useUpdateUser();

  const [editing, setEditing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirm, setConfirm] = useState<"deactivate" | "reactivate" | "end-all" | null>(null);

  if (showLoading || user.isPending) return <PageSkeleton />;
  if (user.isError) {
    const missing = user.error instanceof ApiError && user.error.status === 404;
    return <Alert tone={missing ? "warning" : "critical"} title={missing ? "User not found" : "Could not load"}>{user.error.message}</Alert>;
  }

  const u = user.data;
  const isMe = u.id === myId;
  const locked = !!u.lockedUntil && new Date(u.lockedUntil) > new Date();
  const actionError = [update.error, unlock.error, endAll.error, endSession.error].find((e) => e instanceof ApiError) as ApiError | undefined;

  const runConfirm = () => {
    const done = { onSuccess: () => setConfirm(null) };
    if (confirm === "deactivate") update.mutate({ id: u.id, values: { isActive: false }, version: u.version }, done);
    if (confirm === "reactivate") update.mutate({ id: u.id, values: { isActive: true }, version: u.version }, done);
    if (confirm === "end-all") endAll.mutate(undefined, done);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {embedded ? (
          <h2 className="text-section-title">Login and access</h2>
        ) : (
          <>
            <BackButton fallback="/dashboard" className="-ml-2" />
            <h1 className="text-page-title">{u.fullName}</h1>
          </>
        )}
        <span className="text-ink-muted">{roleNames(u.roles)}</span>
        <UserStatus user={u} />
        <div className="ml-auto flex flex-wrap gap-2">
          {canUpdate && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil size={16} aria-hidden /> Edit
            </Button>
          )}
          {canUpdate && locked && (
            <Button variant="secondary" disabled={unlock.isPending} onClick={() => unlock.mutate(u.id)}>
              <LockOpen size={16} aria-hidden /> Unlock
            </Button>
          )}
          {canReset && u.isActive && (
            <Button variant="secondary" onClick={() => setResetting(true)}>
              <KeyRound size={16} aria-hidden /> Reset password
            </Button>
          )}
          {canDeactivate && !isMe && (
            <Button variant={u.isActive ? "danger" : "primary"} onClick={() => setConfirm(u.isActive ? "deactivate" : "reactivate")}>
              {u.isActive ? "Deactivate" : "Reactivate"}
            </Button>
          )}
        </div>
      </div>

      {isMe && <Alert tone="info" title="This is your own account">Change your password and devices on My account. You cannot deactivate yourself or change your own roles.</Alert>}
      {locked && (
        <Alert tone="critical" title="Locked after too many wrong passwords">
          Unlocks by itself at <span className="font-mono">{formatDateTime(u.lockedUntil, hospital.timezone)}</span>. Unlock now if you are sure it was them.
        </Alert>
      )}
      {actionError && <Alert tone="critical" title="Not done">{actionError.message}</Alert>}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Account">
          <dl>
            <Row label="Email (login)">{u.email}</Row>
            <Row label="Phone">{u.phone && <span className="font-mono">{formatPhone(u.phone)}</span>}</Row>
            <Row label={u.roles.length === 1 ? "Role" : "Roles"}>
              {roleNames(u.roles)}{" "}
              <Link href="/settings/roles" className="text-label text-primary hover:underline">
                See what it can do
              </Link>
            </Row>
            <Row label="Last login">{u.lastLoginAt ? <span className="font-mono">{formatDateTime(u.lastLoginAt, hospital.timezone)}</span> : "Never"}</Row>
            <Row label="Password set">
              {u.mustChangePassword ? (
                u.temporaryPasswordExpiresAt && new Date(u.temporaryPasswordExpiresAt) <= new Date() ? (
                  "Temporary password expired. Reset it to give them a new one."
                ) : (
                  <>
                    Temporary password, works until{" "}
                    <span className="font-mono">{u.temporaryPasswordExpiresAt ? formatDateTime(u.temporaryPasswordExpiresAt, hospital.timezone) : ""}</span>
                  </>
                )
              ) : u.passwordChangedAt && <span className="font-mono">{formatDateTime(u.passwordChangedAt, hospital.timezone)}</span>}
            </Row>
            <Row label="Wrong passwords">{u.failedLoginCount > 0 ? `${u.failedLoginCount} since last login` : "None"}</Row>
            <Row label="Created">
              <span className="font-mono">{formatDateTime(u.createdAt, hospital.timezone)}</span>
            </Row>
          </dl>
        </Card>

        {linkedStaff}

        {canManageSessions && (
          <Card
            title="Logged in on"
            description="Each device stays logged in for up to 12 hours, or until it is idle for the hospital's limit."
            action={
              sessions.data && sessions.data.length > 0 && !isMe ? (
                <Button variant="ghost" size="sm" onClick={() => setConfirm("end-all")}>
                  <LogOut size={16} aria-hidden /> Log out everywhere
                </Button>
              ) : undefined
            }
          >
            <SessionsList
              sessions={sessions.data}
              loading={sessions.isPending}
              ending={endSession.isPending}
              onEnd={(s) => endSession.mutate(s.id)}
              emptyMessage="Not logged in anywhere right now."
            />
          </Card>
        )}

        {activity}
      </div>

      {canUpdate && <UserFormDialog user={u} open={editing} onClose={() => setEditing(false)} />}
      <ResetPasswordDialog user={resetting ? u : null} onClose={() => setResetting(false)} />
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={
          confirm === "deactivate" ? `Deactivate ${u.fullName}?` : confirm === "reactivate" ? `Reactivate ${u.fullName}?` : `Log ${u.fullName} out everywhere?`
        }
        confirmLabel={confirm === "deactivate" ? "Deactivate login" : confirm === "reactivate" ? "Reactivate login" : "Log out everywhere"}
        tone={confirm === "reactivate" ? "primary" : "danger"}
        pending={update.isPending || endAll.isPending}
        onConfirm={runConfirm}
      >
        <p>
          {confirm === "deactivate"
            ? "They are logged out at once and cannot log in until reactivated. Their records and audit history are kept."
            : confirm === "reactivate"
              ? "They can log in again with their current password."
              : "Every device they are logged in on is logged out now. Their password does not change. Use this if a device was lost or left logged in."}
        </p>
      </ConfirmDialog>
    </>
  );
}
