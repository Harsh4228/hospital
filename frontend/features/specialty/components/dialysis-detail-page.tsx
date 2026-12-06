"use client";

import { useState } from "react";
import { PatientHeader } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDay } from "@/shared/lib/format";
import { useDialysisSession, useMarkDialysisError } from "../hooks/use-specialty";
import { ACCESS_LABELS } from "../types";
import { MarkErrorDialog } from "./mark-error-dialog";

const bp = (s: number | null, d: number | null) => (s === null ? "—" : `${s}/${d}`);
const unit = (v: number | null, u: string) => (v === null ? "—" : `${v} ${u}`);

export function DialysisDetailPage({ sessionId }: { sessionId: string }) {
  const q = useDialysisSession(sessionId);
  const showLoading = useMinimumLoading(q.isPending);
  const canManage = usePermission("specialty.manage");
  const mark = useMarkDialysisError(sessionId);
  const [marking, setMarking] = useState(false);

  if (showLoading || q.isPending) return <PageSkeleton variant="patient" />;
  if (q.error) return <Alert tone="critical" title="Session not loaded">{q.error.message}</Alert>;
  const s = q.data;
  const mono = (v: string) => <span className="font-mono">{v}</span>;

  return (
    <>
      <PatientHeader patientId={s.patient.id} />
      <PageHeader
        title="Dialysis session"
        description={`${s.patient.fullName}, ${formatDay(s.sessionDate)}`}
        actions={
          canManage &&
          !s.enteredInError && (
            <Button variant="ghost" onClick={() => setMarking(true)}>
              Mark in error
            </Button>
          )
        }
      />
      {s.enteredInError && (
        <Alert tone="warning" title="Entered in error">
          {s.errorReason}
        </Alert>
      )}
      {s.complications && (
        <Alert tone="warning" title="Complications">
          {s.complications}
        </Alert>
      )}
      <Card title="Session">
        <DetailList>
          <DetailRow label="Date">{mono(formatDay(s.sessionDate))}</DetailRow>
          <DetailRow label="Machine">{s.machine}</DetailRow>
          <DetailRow label="Access">{ACCESS_LABELS[s.accessType]}</DetailRow>
          <DetailRow label="Duration">{mono(unit(s.durationMinutes, "min"))}</DetailRow>
          <DetailRow label="Weight before / after">{mono(`${s.preWeightKg} kg / ${unit(s.postWeightKg, "kg")}`)}</DetailRow>
          <DetailRow label="Weight off">{mono(unit(s.weightLossKg, "kg"))}</DetailRow>
          <DetailRow label="BP before / after">{mono(`${bp(s.preBpSystolic, s.preBpDiastolic)} / ${bp(s.postBpSystolic, s.postBpDiastolic)}`)}</DetailRow>
          <DetailRow label="UF goal / removed">{mono(`${unit(s.ufGoalMl, "ml")} / ${unit(s.ufRemovedMl, "ml")}`)}</DetailRow>
          <DetailRow label="Heparin">{mono(unit(s.heparinUnits, "units"))}</DetailRow>
          <DetailRow label="Nurse">{s.nurse.name ?? "Unknown"}</DetailRow>
          {s.note && <DetailRow label="Note">{s.note}</DetailRow>}
        </DetailList>
      </Card>
      {marking && (
        <MarkErrorDialog
          what="Dialysis session"
          pending={mark.isPending}
          error={mark.error}
          onClose={() => setMarking(false)}
          onConfirm={(reason, done) => mark.mutate({ version: s.version, reason }, { onSuccess: done })}
        />
      )}
    </>
  );
}
