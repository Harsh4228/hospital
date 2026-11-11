"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { PageSkeleton } from "@/shared/components/skeleton";
import { useStartVisit } from "../hooks/use-opd";

// Starts or reopens the consultation visit for an appointment once, then redirects to the
// visit page.
export function ConsultStartPage({ appointmentId }: { appointmentId: string }) {
  const router = useRouter();
  const start = useStartVisit();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start.mutate(appointmentId, {
      onSuccess: (visit) => {
        router.replace(`/opd/visits/${visit.id}`);
      },
    });
  }, [appointmentId, router, start]);

  if (start.error) {
    return (
      <div className="flex flex-col gap-4">
        <Alert tone="critical" title="Could not start consultation">
          {start.error.message}
        </Alert>
        <div>
          <Link href="/appointments" className={buttonClass("secondary")}>
            Back to queue
          </Link>
        </div>
      </div>
    );
  }

  return <PageSkeleton variant="patient" />;
}

