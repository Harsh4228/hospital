import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderOptions } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { SessionContext, type SessionInfo } from "@/shared/lib/session-context";

// Test helper: renders a component inside what the staff app gives it (a fresh query cache and
// a logged-in session), so a test only states the permissions it is about.
//
//   renderWithApp(<StockPage />, { permissions: ["inventory.read"] });
export function testSession(permissions: string[] = []): SessionInfo {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    userName: "Asha Rao",
    roleName: "Store",
    permissions: new Set(permissions),
    hospital: { name: "Test Hospital", timezone: "Asia/Kolkata", currency: "INR" },
  };
}

export function renderWithApp(ui: ReactElement, { permissions = [], ...options }: { permissions?: string[] } & Omit<RenderOptions, "wrapper"> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const session = testSession(permissions);
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <SessionContext value={session}>{children}</SessionContext>
      </QueryClientProvider>
    );
  }
  return { queryClient, ...render(ui, { wrapper: Wrapper, ...options }) };
}
