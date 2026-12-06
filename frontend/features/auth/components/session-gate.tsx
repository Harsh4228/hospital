"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, type ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { HealingLoader } from "@/shared/components/healing-loader";
import { LOADER_MIN_MS, useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { ApiError } from "@/shared/lib/api-client";
import { SessionContext, type SessionInfo } from "@/shared/lib/session-context";
import { useLogout, useMe } from "../hooks/use-auth";
import { roleNames } from "../types";
import { IdleLogout } from "./idle-logout";

function FullScreenMessage({ children }: { children: ReactNode }) {
  return <div className="grid min-h-full place-items-center p-6 text-ink-muted">{children}</div>;
}

// Wraps every staff screen: loads who is logged in, sends them to log in or change a
// temporary password when needed, and starts the inactivity timer. A kiosk screen (the
// waiting-room TV) has nobody at it, so it skips the inactivity logout; its login should hold
// only appointments.queue.display.
export function SessionGate({ children, kiosk = false }: { children: ReactNode; kiosk?: boolean }) {
  const router = useRouter();
  const me = useMe();
  const logout = useLogout();

  const expired = me.error instanceof ApiError && me.error.status === 401;
  const mustChangePassword = me.data?.user.mustChangePassword ?? false;

  useEffect(() => {
    // Logging out clears the session hint cookie, so /login does not bounce back here.
    const reason = me.error instanceof ApiError && me.error.code === "SESSION_IDLE" ? "idle" : "expired";
    if (expired) logout.mutate(undefined, { onSettled: () => router.replace(`/login?reason=${reason}`) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expired]);

  useEffect(() => {
    if (mustChangePassword) router.replace("/change-password");
  }, [mustChangePassword, router]);

  const session = useMemo<SessionInfo | null>(
    () =>
      me.data
        ? {
            userId: me.data.user.id,
            userName: me.data.user.fullName,
            roleName: roleNames(me.data.user.roles),
            permissions: new Set(me.data.permissions),
            hospital: me.data.hospital,
          }
        : null,
    [me.data],
  );
  // The large loader with its rotating messages plays at least LOADER_MIN_MS when the app opens.
  const showLoader = useMinimumLoading(!session || mustChangePassword, LOADER_MIN_MS);

  if (me.isError && !expired) {
    return (
      <FullScreenMessage>
        <div className="flex max-w-md flex-col gap-4">
          <Alert tone="critical" title="Hospital could not load">
            {me.error instanceof ApiError ? me.error.message : "The server could not be reached."}
          </Alert>
          <Button variant="secondary" onClick={() => me.refetch()}>
            Try again
          </Button>
        </div>
      </FullScreenMessage>
    );
  }

  if (showLoader || !session) return (
      <FullScreenMessage>
        <HealingLoader size="lg" />
      </FullScreenMessage>
    );

  return (
    <SessionContext value={session}>
      {!kiosk && <IdleLogout idleMinutes={me.data!.hospital.sessionIdleMinutes} />}
      {children}
    </SessionContext>
  );
}
