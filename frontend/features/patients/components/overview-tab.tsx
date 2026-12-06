"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDay, formatPhone } from "@/shared/lib/format";
import { ALLERGY_KIND_LABELS, BLOOD_GROUP_LABELS, CATEGORY_LABELS, GENDER_LABELS, ID_PROOF_LABELS, SEVERITY_LABELS } from "../labels";
import type { Patient } from "../types";
import { EditPatientDialog } from "./edit-patient-dialog";
import { MedicalHistoryDialog } from "./medical-history-dialog";

const SEVERITY_TONE = { MILD: "warning", MODERATE: "warning", SEVERE: "critical" } as const;

export function OverviewTab({ patient }: { patient: Patient }) {
  const canEdit = usePermission("patients.update");
  const canEditHistory = usePermission("patients.history.update");
  const [editing, setEditing] = useState<"details" | "history" | null>(null);
  const address = [patient.addressLine1, patient.addressLine2, patient.city, patient.state, patient.postalCode].filter(Boolean).join(", ");

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card
        title="Details"
        action={
          canEdit && (
            <Button variant="ghost" size="sm" onClick={() => setEditing("details")}>
              <Pencil size={16} aria-hidden /> Edit details
            </Button>
          )
        }
      >
        <DetailList>
          <DetailRow label="Gender">{GENDER_LABELS[patient.gender]}</DetailRow>
          <DetailRow label="Date of birth">
            {formatDay(patient.dateOfBirth)}
            {patient.dobIsEstimated && <span className="text-ink-muted"> (estimated from age)</span>}
          </DetailRow>
          <DetailRow label="Phone">
            <span className="font-mono">{formatPhone(patient.phone)}</span>
            {patient.alternatePhone && <span className="font-mono text-ink-muted"> · {formatPhone(patient.alternatePhone)}</span>}
          </DetailRow>
          <DetailRow label="Email">{patient.email}</DetailRow>
          <DetailRow label="Address">{address || null}</DetailRow>
          <DetailRow label="ID proof">
            {patient.idProof && (
              <>
                {ID_PROOF_LABELS[patient.idProof.type]} <span className="font-mono">•••• {patient.idProof.last4}</span>
              </>
            )}
          </DetailRow>
          <DetailRow label="Emergency contact">
            {patient.emergencyContact && (
              <>
                {patient.emergencyContact.name}
                {patient.emergencyContact.relation && ` (${patient.emergencyContact.relation})`}
                {patient.emergencyContact.phone && <span className="font-mono"> · {formatPhone(patient.emergencyContact.phone)}</span>}
              </>
            )}
          </DetailRow>
        </DetailList>
      </Card>

      <Card title="Category and insurance" description="Decides the price list and who pays">
        <DetailList>
          <DetailRow label="Category">
            {CATEGORY_LABELS[patient.category]}
            {patient.corporateName && <span className="text-ink-muted"> · {patient.corporateName}</span>}
          </DetailRow>
          <DetailRow label="Card number">{patient.categoryCardNumber && <span className="font-mono">{patient.categoryCardNumber}</span>}</DetailRow>
          <DetailRow label="Insurance">
            {patient.insurance && (
              <>
                {patient.insurance.insurerName}
                {patient.insurance.policyNumber && <span className="font-mono"> · {patient.insurance.policyNumber}</span>}
                {patient.insurance.validUntil && (
                  <span className={patient.insurance.validUntil < new Date().toISOString().slice(0, 10) ? "text-critical" : "text-ink-muted"}>
                    {" "}
                    · valid until {formatDay(patient.insurance.validUntil)}
                    {patient.insurance.validUntil < new Date().toISOString().slice(0, 10) && " (expired)"}
                  </span>
                )}
              </>
            )}
          </DetailRow>
          <DetailRow label="ABHA">
            {patient.abha && (
              <span className="flex flex-col">
                {patient.abha.number && <span className="font-mono">{patient.abha.number}</span>}
                {patient.abha.address && <span className="font-mono text-ink-muted">{patient.abha.address}</span>}
                <span className="text-label text-ink-muted">{patient.abha.verifiedAt ? "Verified with ABDM" : "Entered by hand, not verified"}</span>
              </span>
            )}
          </DetailRow>
        </DetailList>
        <p className="mt-2 text-label text-ink-muted">Upload the insurance card front and back under Documents, as “Insurance card”.</p>
      </Card>

      <Card
        title="Medical history"
        action={
          canEditHistory && (
            <Button variant="ghost" size="sm" onClick={() => setEditing("history")}>
              <Pencil size={16} aria-hidden /> Edit history
            </Button>
          )
        }
      >
        <DetailList>
          <DetailRow label="Blood group">{patient.bloodGroup && <span className="font-mono">{BLOOD_GROUP_LABELS[patient.bloodGroup]}</span>}</DetailRow>
          <DetailRow label="Allergies">
            {patient.allergies.length > 0 ? (
              <ul className="flex flex-col gap-1">
                {patient.allergies.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-critical">{a.allergen}</span>
                    <span className="text-label text-ink-muted">{ALLERGY_KIND_LABELS[a.kind]}</span>
                    <StatusPill tone={SEVERITY_TONE[a.severity]}>{SEVERITY_LABELS[a.severity]}</StatusPill>
                    {a.reaction && <span className="text-label text-ink-muted">{a.reaction}</span>}
                  </li>
                ))}
              </ul>
            ) : patient.noKnownAllergies ? (
              "No known allergies"
            ) : (
              <StatusPill tone="warning">Not recorded</StatusPill>
            )}
          </DetailRow>
          <DetailRow label="Chronic conditions">
            {patient.conditions.length > 0 && (
              <ul>
                {patient.conditions.map((c) => (
                  <li key={c.id}>
                    {c.description}
                    {c.icd10Code && <span className="font-mono text-ink-muted"> · {c.icd10Code}</span>}
                    {c.year && <span className="font-mono text-ink-muted"> · since {c.year}</span>}
                    {c.notes && <span className="block text-label text-ink-muted">{c.notes}</span>}
                  </li>
                ))}
              </ul>
            )}
          </DetailRow>
          <DetailRow label="Past surgeries">
            {patient.surgeries.length > 0 && (
              <ul>
                {patient.surgeries.map((s) => (
                  <li key={s.id}>
                    {s.description}
                    {s.year && <span className="font-mono text-ink-muted"> · {s.year}</span>}
                    {s.notes && <span className="block text-label text-ink-muted">{s.notes}</span>}
                  </li>
                ))}
              </ul>
            )}
          </DetailRow>
        </DetailList>
      </Card>

      {canEdit && <EditPatientDialog patient={patient} open={editing === "details"} onClose={() => setEditing(null)} />}
      {canEditHistory && <MedicalHistoryDialog patient={patient} open={editing === "history"} onClose={() => setEditing(null)} />}
    </div>
  );
}
