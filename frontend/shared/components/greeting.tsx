"use client";

import { useSessionInfo } from "@/shared/lib/session-context";

export function Greeting() {
  const { userName, roleName, hospital } = useSessionInfo();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <h1 className="text-page-title">Welcome, {userName.split(" ")[0]}</h1>
      <span className="text-ink-muted">
        {roleName} · {hospital.name}
      </span>
    </div>
  );
}
