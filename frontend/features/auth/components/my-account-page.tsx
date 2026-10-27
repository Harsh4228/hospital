"use client";

import { KeyRound, LogOut } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { formatDateTime, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { applyTheme, useTheme } from "@/shared/lib/theme";
import { useEndMyOtherSessions, useEndMySession, useMe, useMySessions } from "../hooks/use-auth";
import { roleNames } from "../types";
import { SessionsList } from "./sessions-list";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-2 border-b border-border py-2 last:border-b-0">
      <dt className="text-label text-ink-muted">{label}</dt>
      <dd>{children || <span className="text-ink-muted">—</span>}</dd>
    </div>
  );
}

// Every user's own page: who they are in Hospital, their password, and where they are logged in.
export function MyAccountPage() {
  const { hospital } = useSessionInfo();
  const me = useMe();
  const sessions = useMySessions();
  const endOne = useEndMySession();
  const endOthers = useEndMyOtherSessions();
  const theme = useTheme();
  const [endedOthers, setEndedOthers] = useState(false);

  if (!me.data) return <PageSkeleton />;
  const u = me.data.user;
  const others = sessions.data?.filter((s) => !s.current).length ?? 0;

  return (
    <>
      <PageHeader title="My account" description={`${u.fullName} · ${roleNames(u.roles)}`} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Profile" description="Ask an admin to change your name, email or roles.">
          <dl>
            <Row label="Name">{u.fullName}</Row>
            <Row label="Email (login)">{u.email}</Row>
            <Row label="Phone">{u.phone && <span className="font-mono">{formatPhone(u.phone)}</span>}</Row>
            <Row label={u.roles.length === 1 ? "Role" : "Roles"}>{roleNames(u.roles)}</Row>
            <Row label="Last login">{u.lastLoginAt && <span className="font-mono">{formatDateTime(u.lastLoginAt, hospital.timezone)}</span>}</Row>
          </dl>
        </Card>

        <Card title="Password and display">
          <dl>
            <Row label="Password set">{u.passwordChangedAt && <span className="font-mono">{formatDateTime(u.passwordChangedAt, hospital.timezone)}</span>}</Row>
            <Row label="Theme">{theme === "dark" ? "Night shift (dark)" : "Day (light)"}</Row>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Link href="/change-password" className={buttonClass("secondary")}>
              <KeyRound size={16} aria-hidden /> Change password
            </Link>
            <Button variant="secondary" onClick={() => applyTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? "Use day theme" : "Use night-shift theme"}
            </Button>
          </div>
        </Card>

        <Card
          title="Where you are logged in"
          description="If you see a device you do not recognise, log it out and change your password."
          action={
            others > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={endOthers.isPending}
                onClick={() => endOthers.mutate(undefined, { onSuccess: () => setEndedOthers(true) })}
              >
                <LogOut size={16} aria-hidden /> Log out other devices
              </Button>
            ) : undefined
          }
        >
          {endedOthers && others === 0 && <Alert tone="success" title="Other devices logged out" />}
          <SessionsList
            sessions={sessions.data}
            loading={sessions.isPending}
            ending={endOne.isPending}
            onEnd={(s) => endOne.mutate(s.id)}
            emptyMessage="Only this device."
          />
        </Card>
      </div>
    </>
  );
}
