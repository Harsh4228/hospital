"use client";

import { CalendarPlus, Megaphone, MonitorPlay } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Combobox } from "@/shared/components/combobox";
import { Field, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { StatCard } from "@/shared/components/stat-card";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAppointments, useCallNext, useDoctorDays } from "../hooks/use-appointments";
import { APPOINTMENT_STATUS, APPOINTMENT_STATUSES, type AppointmentStatus } from "../types";
import { AppointmentsTable } from "./appointments-table";

const noSubscribe = () => () => {};
const dayFromUrl = () => new URLSearchParams(window.location.search).get("date") ?? "";

// The day's appointments and walk-ins in token order, for the front desk and the doctors. Today
// refreshes itself so everyone sees the same queue.
export function QueuePage() {
  const { hospital } = useSessionInfo();
  const canBook = usePermission("appointments.book");
  const canConsult = usePermission("appointments.consult");
  const canDisplay = usePermission("appointments.queue.display");
  const callNext = useCallNext();
  // Today and ?date= are only known in the browser (Cache Components keep render free of them).
  const today = useSyncExternalStore(noSubscribe, () => todayIn(hospital.timezone), () => "");
  const linked = useSyncExternalStore(noSubscribe, dayFromUrl, () => "");
  const queue = useListState({ pageSize: 50, filters: { date: "", doctorId: "", status: "" } });
  const { doctorId, status } = queue.filters;
  const date = queue.filters.date || linked || today;
  const doctors = useDoctorDays(date);
  const isToday = date === today;
  const list = useAppointments(
    { page: queue.page, pageSize: 50, date, doctorId: doctorId || undefined, status: (status || undefined) as AppointmentStatus | undefined },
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
          <>
            {isToday && doctorId && canConsult && (
              <Button
                variant="secondary"
                disabled={callNext.isPending}
                onClick={() => callNext.mutate(doctorId, { onSuccess: (a) => toast(`Token ${a.tokenNumber} called in`) })}
              >
                <Megaphone size={18} aria-hidden /> Call next
              </Button>
            )}
            {canDisplay && (
              <a href="/queue-display" target="_blank" rel="noopener" className={buttonClass("secondary")}>
                <MonitorPlay size={18} aria-hidden /> Waiting-room screen
              </a>
            )}
            {canBook && (
              <Link href="/appointments/new" className={buttonClass("primary")}>
                <CalendarPlus size={18} aria-hidden /> Book appointment
              </Link>
            )}
          </>
        }
      />
      {callNext.error && (
        <Alert tone="warning" title="Nobody called in">
          {callNext.error.message}
        </Alert>
      )}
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
        pagination={list.data && { ...list.data.meta, onPageChange: queue.setPage }}
        emptyMessage={doctorId || status ? "No appointment matches." : "No appointments on this day."}
        toolbar={
          <>
            <Field label="Day" htmlFor="queue-date">
              <DatePicker
                id="queue-date"
                className="max-w-48"
                value={date}
                onChange={(e) => queue.setFilter("date", e.target.value)}
              />
            </Field>
            <Field label="Doctor" htmlFor="queue-doctor">
              <Combobox
                id="queue-doctor"
                className="max-w-64"
                value={doctorId}
                onChange={(v) => queue.setFilter("doctorId", v)}
                loading={doctors.isPending}
                placeholder="All doctors"
                emptyMessage="No doctor matches."
                options={[
                  { value: "", label: "All doctors" },
                  ...(doctors.data ?? []).map((d) => ({
                    value: d.id,
                    label: d.fullName,
                    caption: [d.department?.name ?? d.specialty, d.onLeave ? "On leave" : null].filter(Boolean).join(" · ") || undefined,
                  })),
                ]}
              />
            </Field>
            <Field label="Status" htmlFor="queue-status">
              <Select
                id="queue-status"
                className="max-w-44"
                value={status}
                onChange={(e) => queue.setFilter("status", e.target.value)}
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
