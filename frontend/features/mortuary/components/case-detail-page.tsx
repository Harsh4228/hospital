"use client";

import { Printer } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useMortuaryCase } from "../hooks/use-mortuary";
import { CASE_STATUS, ID_TYPE_LABELS, MANNER_LABELS, SOURCE_LABELS } from "../types";
import { CertificateDialog, MoveChamberDialog, ReleaseDialog, UpdateCaseDialog } from "./case-dialogs";

type Open = "release" | "certificate" | "update" | "move" | null;

export function MortuaryCaseDetailPage({ caseId }: { caseId: string }) {
  const { hospital } = useSessionInfo();
  const tz = hospital.timezone;
  const q = useMortuaryCase(caseId);
  const canManage = usePermission("mortuary.manage");
  const canRelease = usePermission("mortuary.release");
  const [open, setOpen] = useState<Open>(null);

  if (q.isPending) return <PageSkeleton variant="patient" />;
  if (q.isError) {
    return (
      <Alert tone="warning" title="The record did not load">
        {q.error.message}
      </Alert>
    );
  }
  const c = q.data;
  const inStorage = c.status === "IN_STORAGE";
  const r = c.release;
  const cert = c.certificate;

  return (
    <>
      <PageHeader
        title={c.displayName}
        description={`${c.caseNumber}${c.patient ? `, ${c.patient.mrn}` : ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {canManage && inStorage && (
              <Button variant="secondary" onClick={() => setOpen("update")}>
                Edit record
              </Button>
            )}
            {canManage && inStorage && (
              <Button variant="secondary" onClick={() => setOpen("move")}>
                {c.chamber ? "Move chamber" : "Assign chamber"}
              </Button>
            )}
            {canRelease && inStorage && <Button onClick={() => setOpen("release")}>Release body</Button>}
          </div>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Body">
          <DetailList>
            <DetailRow label="Status">
              <span className="flex flex-wrap gap-1">
                <StatusPill tone={CASE_STATUS[c.status].tone}>{CASE_STATUS[c.status].label}</StatusPill>
                {c.isMlc && <StatusPill tone="warning">Medico-legal</StatusPill>}
              </span>
            </DetailRow>
            <DetailRow label="Time of death">
              <span className="font-mono">{formatDateTime(c.timeOfDeath, tz)}</span>
            </DetailRow>
            <DetailRow label="Source">{SOURCE_LABELS[c.source]}</DetailRow>
            <DetailRow label="Cause of death">{c.causeOfDeath}</DetailRow>
            <DetailRow label="Chamber">{c.chamber && <span className="font-mono">{c.chamber.code}</span>}</DetailRow>
            <DetailRow label="Admitted">
              <span className="font-mono">{formatDateTime(c.admittedAt, tz)}</span> ({c.daysInStorage} {c.daysInStorage === 1 ? "day" : "days"})
            </DetailRow>
            <DetailRow label="Post-mortem">{c.postMortemRequested ? (c.postMortemDone ? "Done" : "Requested, not done") : "Not requested"}</DetailRow>
            {c.isMlc && (
              <>
                <DetailRow label="Police station">{c.policeStation}</DetailRow>
                <DetailRow label="FIR number">{c.firNumber && <span className="font-mono">{c.firNumber}</span>}</DetailRow>
                <DetailRow label="Emergency case">{c.emergencyCaseId && <Link href={`/emergency/${c.emergencyCaseId}`} className="text-primary underline">Open the emergency case</Link>}</DetailRow>
              </>
            )}
          </DetailList>
        </Card>
        <Card
          title="Cause of death certificate"
          description="Details for Form 4 / 4A"
          action={
            <div className="flex gap-2">
              {cert && (
                <Link href={`/mortuary/cases/${c.id}/certificate`} className={buttonClass("ghost", "sm")}>
                  <Printer size={16} aria-hidden /> Print
                </Link>
              )}
              {canManage && (
                <Button variant="ghost" size="sm" onClick={() => setOpen("certificate")}>
                  {cert ? "Edit details" : "Add details"}
                </Button>
              )}
            </div>
          }
        >
          {cert ? (
            <DetailList>
              <DetailRow label="I (a) Immediate">{cert.immediateCause}</DetailRow>
              <DetailRow label="(b) Due to">{cert.antecedentCause}</DetailRow>
              <DetailRow label="(c) Underlying">{cert.underlyingCause}</DetailRow>
              <DetailRow label="II Other conditions">{cert.otherConditions}</DetailRow>
              <DetailRow label="Manner">{MANNER_LABELS[cert.mannerOfDeath]}</DetailRow>
              <DetailRow label="Certified by">
                {cert.certifyingDoctorName}
                {cert.certifyingDoctorRegNo && <span className="font-mono"> ({cert.certifyingDoctorRegNo})</span>}
              </DetailRow>
            </DetailList>
          ) : (
            <p className="text-ink-muted">Not recorded yet.</p>
          )}
        </Card>
        {r && (
          <Card title="Handover">
            <DetailList>
              <DetailRow label="Released">
                <span className="font-mono">{formatDateTime(r.releasedAt, tz)}</span>
              </DetailRow>
              <DetailRow label="Received by">
                {r.receiverName} ({r.receiverRelation})
              </DetailRow>
              <DetailRow label="ID proof">
                {ID_TYPE_LABELS[r.receiverIdType]} ending <span className="font-mono">{r.receiverIdLast4}</span>
              </DetailRow>
              <DetailRow label="Phone">
                <span className="font-mono">{formatPhone(r.receiverPhone)}</span>
              </DetailRow>
              <DetailRow label="Witness">{r.witnessName}</DetailRow>
              <DetailRow label="Police NOC">{r.policeNocReference && <span className="font-mono">{r.policeNocReference}</span>}</DetailRow>
              <DetailRow label="Released by">{r.releasedByName}</DetailRow>
              <DetailRow label="Note">{r.note}</DetailRow>
            </DetailList>
          </Card>
        )}
      </div>
      {open === "release" && <ReleaseDialog mortuaryCase={c} onClose={() => setOpen(null)} />}
      {open === "certificate" && <CertificateDialog mortuaryCase={c} onClose={() => setOpen(null)} />}
      {open === "update" && <UpdateCaseDialog mortuaryCase={c} onClose={() => setOpen(null)} />}
      {open === "move" && <MoveChamberDialog mortuaryCase={c} onClose={() => setOpen(null)} />}
    </>
  );
}
