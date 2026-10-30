"use client";

import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { buttonClass } from "@/shared/components/button";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { StatCard } from "@/shared/components/stat-card";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useAppointments, useDoctorDays } from "../hooks/use-appointments";
import { APPOINTMENT_STATUS, APPOINTMENT_STATUSES, type AppointmentStatus } from "../types";
import { AppointmentsTable } from "./appointments-table";

const noSubscribe = () => () => {};
const dayFromUrl = () => new URLSearchParams(window.location.search).get("date") ?? "";

// The day's appointments and walk-ins in token order, for the front desk and the doctors. Today
// refreshes itself so everyone sees the same queue.
export function QueuePage() {
  const { hospital } = useSessionInfo();
  const canBook = usePermission("appointments.book");
  // Today and ?date= are only known in the browser (Cache Components keep render free of them).
  const today = useSyncExternalStore(noSubscribe, () => todayIn(hospital.timezone), () => "");
  const linked = useSyncExternalStore(noSubscribe, dayFromUrl, () => "");
  const [chosen, setChosen] = useState("");
  const date = chosen || linked || today;
  const [doctorId, setDoctorId] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const doctors = useDoctorDays(date);
  const isToday = date === today;
  const list = useAppointments(
    { page, pageSize: 50, date, doctorId: doctorId || undefined, status: (status || undefined) as AppointmentStatus | undefined },
    { live: isToday, enabled: date !== "" },
  );
  const all = useAppointments({ page: 1, pageSize: 100, date, doctorId: doctorId || undefined }, { live: isToday, enabled: date !== "" });
  const count = (s: AppointmentStatus) => all.data?.data.filter((a) => a.status === s).length ?? 0;

  return (
    <>
      <PageHeader
        title={isToday ? "Today's queue" : "Appointments"}
        description={date ? `${formatDay(date)}, in token order${isToday ? ". Updates every 30 seconds." : ""}` : undefined}
        actions={
          canBook && (
            <Link href="/appointments/new" className={buttonClass("primary")}>
              <CalendarPlus size={18} aria-hidden /> Book appointment
            </Link>
          )
        }
      />
      <section aria-label="The day at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Waiting" loading={all.isPending} value={count("CHECKED_IN")} meta="Checked in, not yet called" />
        <StatCard label="With doctor" loading={all.isPending} value={count("IN_CONSULTATION")} meta="In consultation now" />
        <StatCard label="Still to come" loading={all.isPending} value={count("BOOKED")} meta="Booked, not checked in" />
        <StatCard label="Seen" loading={all.isPending} value={count("COMPLETED")} meta={`${count("NO_SHOW")} did not come`} />
      </section>
      <AppointmentsTable
        caption="Appointments"
        appointments={list.data?.data}
        loading={list.isPending}
        busy={list.isPlaceholderData}
        error={list.error?.message}
        pagination={list.data && { ...list.data.meta, onPageChange: setPage }}
        emptyMessage={doctorId || status ? "No appointment matches." : "No appointments on this day."}
        toolbar={
          <>
            <Field label="Day" htmlFor="queue-date">
              <Input
                id="queue-date"
                type="date"
                className="max-w-48"
                value={date}
                onChange={(e) => {
                  setChosen(e.target.value);
                  setPage(1);
                }}
              />
            </Field>
            <Field label="Doctor" htmlFor="queue-doctor">
              <Select
                id="queue-doctor"
                className="max-w-64"
                value={doctorId}
                onChange={(e) => {
                  setDoctorId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All doctors</option>
                {doctors.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName}
                    {d.onLeave ? " (on leave)" : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status" htmlFor="queue-status">
              <Select
                id="queue-status"
                className="max-w-44"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Any status</option>
                {APPOINTMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {APPOINTMENT_STATUS[s].label}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        }
      />
    </>
  );
}
