// How fresh each kind of server data must be. Hooks spread one of these into useQuery instead of
// picking numbers each time, so the same kind of data behaves the same on every screen.
//
//   useQuery({ queryKey, queryFn, ...CACHE.master })
//
// - master:  set up once, changes rarely (departments, services, taxes, tariffs, ID formats,
//            hospital details). Kept 10 minutes; a save in Hospital setup invalidates it at once.
// - record:  a patient's record, a bill, an admission. 30 s (the app default), refetched after
//            every change to it; the version check stops two people overwriting each other.
// - live:    boards people watch (queue, bed board, emergency, front desk). Polled, and refetched
//            when the tab comes back to the front. Polling stops while the tab is hidden.
// - display: the waiting-room TV. Polled even when not focused: nobody clicks a wall screen.
export const POLL = { display: 10_000, board: 30_000, desk: 60_000 } as const;

export const CACHE = {
  master: { staleTime: 10 * 60_000, gcTime: 30 * 60_000 },
  record: { staleTime: 30_000 },
  live: (intervalMs: number = POLL.board) =>
    ({ staleTime: 0, refetchInterval: intervalMs, refetchIntervalInBackground: false, refetchOnWindowFocus: true }) as const,
  display: { staleTime: 0, refetchInterval: POLL.display, refetchIntervalInBackground: true } as const,
} as const;

// Mutations name what they change (`meta: { invalidates: [billingKeys.bills] }`), so a
// STALE_RECORD answer reloads just that data instead of every query in the app.
export interface MutationMeta extends Record<string, unknown> {
  invalidates?: readonly (readonly unknown[])[];
}
