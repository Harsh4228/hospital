"use client";

import { BedDouble, DoorOpen, Stethoscope, Ticket } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PatientPicker, type PickedPatient } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useBedAvailability, useDoctorsToday, useFrontdeskSummary, usePatientLocation } from "../hooks/use-frontdesk";
import { APPOINTMENT_STATUS_WORDS, type BedAvailability, type PatientLocation } from "../types";

// The answer to "where is my relative?": one place, in large type the person at the counter
// can read across the desk. No clinical detail, only where to go.
function LocationAnswer({ location }: { location: PatientLocation }) {
  const { hospital } = useSessionInfo();
  const canPass = usePermission("frontdesk.visitors.manage");
  const { admission, emergency, appointments } = location;
  const today = appointments.filter((a) => a.status !== "CANCELLED");

  if (location.deceased) {
    return (
      <Alert tone="info" title="Please ask the duty manager">
        Front desk cannot give this patient&apos;s location. Call the duty manager to speak with the family.
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {admission && (
        <section aria-label="Admitted" className="flex flex-col gap-3 rounded-md border border-primary bg-primary-soft p-4 sm:p-5">
          <p className="text-label font-medium text-primary">Admitted · {admission.admissionNumber}</p>
          <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="text-[28px] leading-tight font-semibold">{admission.wardName}</span>
            {admission.roomName && <span className="text-[20px] text-ink-muted">{admission.roomName}</span>}
            <span className="font-mono text-[28px] leading-tight font-semibold">Bed {admission.bedCode}</span>
          </p>
          <p className="text-label text-ink-muted">
            Since {formatDateTime(admission.admittedAt, hospital.timezone)}
            {admission.doctorName ? `, under ${admission.doctorName}` : ""}
          </p>
          {canPass && (
            <p>
              <Link href={`/frontdesk/visitors?patient=${location.patient.id}`} className={buttonClass("primary")}>
                <Ticket size={18} aria-hidden /> Issue visitor pass
              </Link>
            </p>
          )}
        </section>
      )}
      {emergency && (
        <section aria-label="In Emergency" className="flex flex-col gap-2 rounded-md border border-warning bg-warning-soft p-4">
          <p className="text-[22px] font-semibold">In Emergency</p>
          <p className="text-label text-ink-muted">
            Case <span className="font-mono">{emergency.caseNumber}</span>, arrived {formatDateTime(emergency.arrivalTime, hospital.timezone)}.{" "}
            {emergency.status === "WAITING" ? "Waiting to be seen." : "Being treated."} Family waits in the Emergency waiting area.
          </p>
        </section>
      )}
      {today.length > 0 && (
        <section aria-label="Today's OPD visits" className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4">
          <h3 className="text-section-title">OPD today</h3>
          <ul className="flex flex-col divide-y divide-border">
            {today.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="flex flex-col">
                  <span className="font-medium">{a.doctorName ?? "Doctor"}</span>
                  <span className="text-label text-ink-muted">
                    {a.room ? `Room ${a.room}` : "Room not set"}
                    {a.time ? ` · ${a.time}` : " · walk-in"}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-mono text-[20px] font-semibold">Token {a.tokenNumber}</span>
                  <StatusPill tone={APPOINTMENT_STATUS_WORDS[a.status]?.tone ?? "neutral"}>{APPOINTMENT_STATUS_WORDS[a.status]?.label ?? a.status}</StatusPill>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!admission && !emergency && today.length === 0 && (
        <Alert tone="info" title="Not in the hospital now">
          {location.patient.fullName} is not admitted, not in Emergency and has no OPD visit today.
        </Alert>
      )}
    </div>
  );
}

function PatientLookup() {
  const [picked, setPicked] = useState<PickedPatient | null>(null);
  const location = usePatientLocation(picked?.id ?? "");
  if (!picked) return <PatientPicker title="Find a patient" onPick={setPicked} />;
  return (
    <section aria-label="Where the patient is" className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <span className="text-section-title">{picked.fullName}</span> <span className="font-mono text-label text-ink-muted">{picked.mrn}</span>
        </p>
        <Button variant="secondary" size="sm" onClick={() => setPicked(null)}>
          Find another patient
        </Button>
      </div>
      {location.isPending ? (
        <ContentSkeleton />
      ) : location.isError ? (
        <Alert tone="critical" title="Location could not load">
          {location.error.message}
        </Alert>
      ) : (
        <LocationAnswer location={location.data} />
      )}
    </section>
  );
}

// One bar per ward: free beds solid teal, then cleaning and reserved, then occupied. Counts in words beside it.
function WardBeds({ beds }: { beds: BedAvailability }) {
  if (beds.wards.length === 0) return <p className="text-ink-muted">No wards set up yet.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {beds.wards.map((w) => {
        const pct = (n: number) => (w.total === 0 ? 0 : (n / w.total) * 100);
        return (
          <li key={w.wardId} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{w.wardName}</span>
              <span className={`font-mono text-label ${w.free === 0 ? "text-warning" : ""}`}>
                {w.free === 0 ? "Full" : `${w.free} free`} <span className="text-ink-muted">of {w.total}</span>
              </span>
            </div>
            <div className="flex h-2 overflow-hidden rounded-pill border border-border bg-surface-sunken" aria-hidden>
              <span className="bg-primary" style={{ width: `${pct(w.free)}%` }} />
              <span className="bg-info" style={{ width: `${pct(w.cleaning)}%` }} />
              <span className="bg-warning" style={{ width: `${pct(w.reserved)}%` }} />
            </div>
            {(w.cleaning > 0 || w.reserved > 0) && (
              <span className="text-caption text-ink-muted">
                {[w.cleaning > 0 && `${w.cleaning} being cleaned`, w.reserved > 0 && `${w.reserved} reserved`].filter(Boolean).join(", ")}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function DoctorsToday() {
  const doctors = useDoctorsToday();
  if (doctors.isPending) return <ContentSkeleton />;
  if (doctors.isError) return <Alert tone="critical" title="Doctors could not load">{doctors.error.message}</Alert>;
  const list = doctors.data.doctors;
  if (list.length === 0) return <p className="text-ink-muted">No OPD sessions today.</p>;
  return (
    <ul className="flex flex-col divide-y divide-border">
      {list.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span className="flex flex-col">
            <span className="font-medium">{d.fullName}</span>
            <span className="text-caption text-ink-muted">{[d.specialty, d.department?.name].filter(Boolean).join(", ") || "OPD"}</span>
          </span>
          {d.onLeave ? (
            <StatusPill tone="neutral">On leave</StatusPill>
          ) : (
            <span className="flex flex-col items-end">
              <span className="font-mono text-label">{d.sessions.map((s) => `${s.start}–${s.end}`).join(", ")}</span>
              <span className="text-caption text-ink-muted">{[...new Set(d.sessions.map((s) => s.room).filter(Boolean))].map((r) => `Room ${r}`).join(", ") || "Room not set"}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

// The enquiry counter: where is a patient, which beds are free, which doctors are in today.
export function EnquiryPage() {
  const summary = useFrontdeskSummary();
  const beds = useBedAvailability();
  const doctors = useDoctorsToday();
  const working = doctors.data?.doctors.filter((d) => !d.onLeave).length;

  return (
    <>
      <PageHeader title="Enquiry desk" description="Where a patient is, free beds and today's doctors. No clinical details are shown here." />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Free beds" icon={BedDouble} loading={summary.isPending} value={summary.data?.freeBeds ?? 0} meta={summary.data ? `of ${summary.data.totalBeds} beds` : undefined} />
        <StatCard label="Doctors in today" icon={Stethoscope} loading={doctors.isPending} value={working ?? 0} meta="With OPD sessions" />
        <StatCard label="Visitors inside" icon={DoorOpen} loading={summary.isPending} value={summary.data?.visitorsInside ?? 0} meta="Checked in on a pass" href="/frontdesk/visitors" />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <PatientLookup />
        <div className="flex flex-col gap-4">
          <Card title="Beds by ward" description="Counts only">
            {beds.isPending ? <ContentSkeleton /> : beds.isError ? <Alert tone="critical" title="Beds could not load">{beds.error.message}</Alert> : <WardBeds beds={beds.data} />}
          </Card>
          <Card title="Doctors today">
            <DoctorsToday />
          </Card>
        </div>
      </div>
    </>
  );
}
