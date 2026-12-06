import type { Metadata } from "next";
import { Suspense } from "react";
import { QueueDisplay } from "@/features/appointments";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Waiting room" };

async function Display({ searchParams }: { searchParams: PageProps<"/queue-display">["searchParams"] }) {
  const params = await searchParams;
  const one = (value: string | string[] | undefined) => (typeof value === "string" && value ? value : undefined);
  return <QueueDisplay doctorId={one(params.doctorId)} departmentId={one(params.departmentId)} />;
}

// /queue-display, optionally ?departmentId= or ?doctorId= for a screen outside one clinic.
export default function Page(props: PageProps<"/queue-display">) {
  return (
    <RequirePermission permission="appointments.queue.display" fallback={<QueueFallback />}>
      <Suspense>
        <Display searchParams={props.searchParams} />
      </Suspense>
    </RequirePermission>
  );
}

function QueueFallback() {
  return (
    <div className="grid min-h-screen place-items-center p-6 text-center text-ink-muted">
      <p>This login cannot open the waiting-room screen. Ask an admin for the &ldquo;appointments.queue.display&rdquo; permission.</p>
    </div>
  );
}
