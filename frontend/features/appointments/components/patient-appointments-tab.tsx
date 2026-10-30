"use client";

import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { buttonClass } from "@/shared/components/button";
import { usePermission } from "@/shared/hooks/use-permission";
import { useAppointments } from "../hooks/use-appointments";
import { AppointmentsTable } from "./appointments-table";

// Patient record tab: every appointment and walk-in, newest first, with the next steps.
export function PatientAppointmentsTab({ patientId }: { patientId: string }) {
  const canBook = usePermission("appointments.book");
  const [page, setPage] = useState(1);
  const list = useAppointments({ page, pageSize: 20, patientId });
  return (
    <div className="flex flex-col gap-4">
      {canBook && (
        <div>
          <Link href={`/appointments/new?patientId=${patientId}`} className={buttonClass("primary")}>
            <CalendarPlus size={18} aria-hidden /> Book appointment
          </Link>
        </div>
      )}
      <AppointmentsTable
        caption="Appointments of this patient"
        appointments={list.data?.data}
        showDate
        showPatient={false}
        loading={list.isPending}
        busy={list.isPlaceholderData}
        error={list.error?.message}
        pagination={list.data && { ...list.data.meta, onPageChange: setPage }}
        emptyMessage="No appointments yet."
      />
    </div>
  );
}
