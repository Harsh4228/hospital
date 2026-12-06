"use client";

import type { ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import { Card } from "@/shared/components/card";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { formatDateTime, formatDay } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useEmrSummary } from "../hooks/use-emr";
import type { EmrSummary } from "../types";
import { ProblemList } from "./problem-list";

const FLAG_WORDS = { NORMAL: "Normal", L: "Low", H: "High", LL: "Critical low", HH: "Critical high" } as const;

function Unavailable() {
  return <p className="text-ink-muted">Not available. You may not have access, or it could not be loaded.</p>;
}

function Section<T>({ title, rows, empty, children }: { title: string; rows: T[] | null; empty: string; children: (rows: T[]) => ReactNode }) {
  return (
    <Card title={title}>
      {rows === null ? <Unavailable /> : rows.length === 0 ? <p className="text-ink-muted">{empty}</p> : children(rows)}
    </Card>
  );
}

function SummaryCards({ summary, timeZone }: { summary: EmrSummary; timeZone: string }) {
  const at = (iso: string | null) => (iso ? formatDateTime(iso, timeZone) : "—");
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section title="Allergies" rows={summary.allergies} empty="No allergies recorded.">
        {(rows) => (
          <ul className="flex flex-wrap gap-2">
            {rows.map((a) => (
              <li key={a}>
                <StatusPill tone="critical">{a}</StatusPill>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Active problems" rows={summary.activeProblems} empty="No active problems.">
        {(rows) => (
          <ul className="flex flex-col gap-1">
            {rows.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2">
                <span className="font-medium">{p.title}</span>
                <span className="font-mono text-label text-ink-muted">
                  {p.icd10Code ?? ""} {p.onsetDate ? `since ${formatDay(p.onsetDate)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Recent OPD visits" rows={summary.opdVisits} empty="No OPD visits.">
        {(rows) => (
          <ul className="flex flex-col gap-1">
            {rows.map((v) => (
              <li key={v.id} className="flex flex-wrap justify-between gap-2">
                <span>
                  <span className="font-mono">{v.visitNumber}</span> {v.doctorName ?? ""}
                </span>
                <span className="font-mono text-label text-ink-muted">
                  {at(v.startedAt)} · {v.status === "COMPLETED" ? "Completed" : "In progress"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Admissions" rows={summary.admissions} empty="No admissions.">
        {(rows) => (
          <ul className="flex flex-col gap-1">
            {rows.map((a) => (
              <li key={a.id} className="flex flex-col gap-0.5">
                <span>
                  <span className="font-mono">{a.admissionNumber}</span> {a.reason ?? ""}
                </span>
                <span className="font-mono text-label text-ink-muted">
                  {at(a.admittedAt)} to {a.dischargedAt ? at(a.dischargedAt) : "now"} · {a.wardName} {a.bedCode} · {a.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Recent verified lab results" rows={summary.labResults} empty="No verified results.">
        {(rows) => (
          <table className="w-full text-left text-label">
            <thead className="text-ink-muted">
              <tr>
                <th className="py-1 font-medium">Test</th>
                <th className="py-1 font-medium">Result</th>
                <th className="py-1 font-medium">Range</th>
                <th className="py-1 font-medium">Verified</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.orderId}-${r.testName}-${r.parameterName}`} className="border-t border-border">
                  <td className="py-1">
                    {r.testName}
                    {r.parameterName !== r.testName ? `: ${r.parameterName}` : ""}
                  </td>
                  <td className="py-1 font-mono">
                    {r.value} {r.unit ?? ""} {r.flag && r.flag !== "NORMAL" && <StatusPill tone={r.flag === "LL" || r.flag === "HH" ? "critical" : "warning"}>{FLAG_WORDS[r.flag]}</StatusPill>}
                  </td>
                  <td className="py-1 font-mono text-ink-muted">{r.referenceRange ?? "—"}</td>
                  <td className="py-1 font-mono text-ink-muted">{at(r.verifiedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section title="Recent vitals" rows={summary.vitals} empty="No vitals recorded.">
        {(rows) => (
          <ul className="flex flex-col gap-1">
            {rows.map((v) => (
              <li key={v.id} className="flex flex-wrap justify-between gap-2 font-mono text-label">
                <span>{at(v.recordedAt)}</span>
                <span>
                  {[
                    v.systolic !== null ? `BP ${v.systolic}/${v.diastolic ?? "—"}` : null,
                    v.pulse !== null ? `Pulse ${v.pulse}` : null,
                    v.temperatureC !== null ? `Temp ${v.temperatureC} °C` : null,
                    v.spo2 !== null ? `SpO2 ${v.spo2}%` : null,
                    v.respiratoryRate !== null ? `RR ${v.respiratoryRate}` : null,
                    v.weightKg !== null ? `${v.weightKg} kg` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

// One patient's clinical summary and problem list. `banner` is the patients feature's
// PatientBanner (allergies always shown).
export function EmrPatientPage({ patientId, banner }: { patientId: string; banner?: ReactNode }) {
  const { hospital } = useSessionInfo();
  const summary = useEmrSummary(patientId);
  return (
    <div className="flex flex-col gap-6">
      {banner}
      <PageHeader title="Clinical summary" description="Allergies, problems, visits, admissions, verified results and vitals." />
      {summary.isPending ? (
        <ContentSkeleton />
      ) : summary.isError ? (
        <Alert tone="warning" title="The summary could not be loaded">
          {summary.error.message}
        </Alert>
      ) : (
        <SummaryCards summary={summary.data} timeZone={hospital.timezone} />
      )}
      <ProblemList patientId={patientId} />
    </div>
  );
}
