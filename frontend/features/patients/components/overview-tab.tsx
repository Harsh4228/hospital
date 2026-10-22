"use client";

import { Pencil } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/shared/components/button";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDay, formatPhone } from "@/shared/lib/format";
import { ALLERGY_KIND_LABELS, BLOOD_GROUP_LABELS, GENDER_LABELS, ID_PROOF_LABELS, SEVERITY_LABELS } from "../labels";
import type { Patient } from "../types";
import { EditPatientDialog } from "./edit-patient-dialog";
import { MedicalHistoryDialog } from "./medical-history-dialog";

function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-section-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-2 border-b border-border py-2 last:border-b-0">
      <dt className="text-label text-ink-muted">{label}</dt>
      <dd>{children || <span className="text-ink-muted">—</span>}</dd>
    </div>
  );
}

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
        <dl>
          <Row label="Gender">{GENDER_LABELS[patient.gender]}</Row>
          <Row label="Date of birth">
            {formatDay(patient.dateOfBirth)}
            {patient.dobIsEstimated && <span className="text-ink-muted"> (estimated from age)</span>}
          </Row>
          <Row label="Phone">
            <span className="font-mono">{formatPhone(patient.phone)}</span>
            {patient.alternatePhone && <span className="font-mono text-ink-muted"> · {formatPhone(patient.alternatePhone)}</span>}
          </Row>
          <Row label="Email">{patient.email}</Row>
          <Row label="Address">{address || null}</Row>
          <Row label="ID proof">
            {patient.idProof && (
              <>
                {ID_PROOF_LABELS[patient.idProof.type]} <span className="font-mono">•••• {patient.idProof.last4}</span>
              </>
            )}
          </Row>
          <Row label="Emergency contact">
            {patient.emergencyContact && (
              <>
                {patient.emergencyContact.name}
                {patient.emergencyContact.relation && ` (${patient.emergencyContact.relation})`}
                {patient.emergencyContact.phone && <span className="font-mono"> · {formatPhone(patient.emergencyContact.phone)}</span>}
              </>
            )}
          </Row>
        </dl>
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
        <dl>
          <Row label="Blood group">{patient.bloodGroup && <span className="font-mono">{BLOOD_GROUP_LABELS[patient.bloodGroup]}</span>}</Row>
          <Row label="Allergies">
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
          </Row>
          <Row label="Chronic conditions">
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
          </Row>
          <Row label="Past surgeries">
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
          </Row>
        </dl>
      </Card>

      {canEdit && <EditPatientDialog patient={patient} open={editing === "details"} onClose={() => setEditing(null)} />}
      {canEditHistory && <MedicalHistoryDialog patient={patient} open={editing === "history"} onClose={() => setEditing(null)} />}
    </div>
  );
}
