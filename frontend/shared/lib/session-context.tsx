"use client";

import { createContext, useContext } from "react";

// What shared UI needs to know about the logged-in user. The auth feature fills it in
// (features/auth SessionGate); shared code reads it without depending on that feature.
export interface SessionInfo {
  userId: string;
  userName: string;
  roleName: string;
  permissions: ReadonlySet<string>;
  hospital: { name: string; timezone: string; currency: string };
}

export const SessionContext = createContext<SessionInfo | null>(null);

export function useSessionInfo(): SessionInfo {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSessionInfo must be used inside SessionGate");
  return session;
}
