"use client";

import { ArrowLeftRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { Skeleton } from "@/shared/components/skeleton";
import { ApiError } from "@/shared/lib/api-client";
import { formatDay, formatPhone } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useMergePatients, usePatient } from "../hooks/use-patients";
import { BLOOD_GROUP_LABELS, CATEGORY_LABELS, GENDER_LABELS } from "../labels";
import type { Patient } from "../types";

const ROWS: { label: string; value: (p: Patient) => string | null }[] = [
  { label: "MRN", value: (p) => p.mrn },
  { label: "Name", value: (p) => p.fullName },
  { label: "Gender", value: (p) => GENDER_LABELS[p.gender] },
  { label: "Date of birth", value: (p) => `${formatDay(p.dateOfBirth)}${p.dobIsEstimated ? " (est.)" : ""}` },
  { label: "Phone", value: (p) => formatPhone(p.phone) },
  { label: "Address", value: (p) => [p.addressLine1, p.city].filter(Boolean).join(", ") || null },
  { label: "ID proof", value: (p) => (p.idProof ? `${p.idProof.type} •••• ${p.idProof.last4}` : null) },
  { label: "ABHA", value: (p) => p.abha?.number ?? null },
  { label: "Category", value: (p) => CATEGORY_LABELS[p.category] },
  { label: "Blood group", value: (p) => (p.bloodGroup ? BLOOD_GROUP_LABELS[p.bloodGroup] : null) },
  { label: "Allergies", value: (p) => (p.allergies.length ? p.allergies.map((a) => a.allergen).join(", ") : p.noKnownAllergies ? "None known" : "Not recorded") },
  { label: "Registered", value: (p) => formatDay(p.createdAt.slice(0, 10)) },
];

// Two records side by side, then the merge: the left one is kept, the right one is merged into
// it. Swapping keeps the older or more complete record.
export function MergePatientsPage({ keepId, mergeId }: { keepId: string; mergeId: string }) {
  const router = useRouter();
  const [ids, setIds] = useState({ keep: keepId, merge: mergeId });
  const keep = usePatient(ids.keep);
  const drop = usePatient(ids.merge);
  const merge = useMergePatients();
  const [reason, setReason] = useState("");
  const [confirmMrn, setConfirmMrn] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  if (keep.isError || drop.isError) {
    return <Alert tone="warning" title="A record could not load">{(keep.error ?? drop.error)?.message}</Alert>;
  }
  if (!keep.data || !drop.data) return <Skeleton className="h-96 w-full" />;
  const k = keep.data;
  const d = drop.data;

  const submit = () => {
    if (reason.trim().length < 5) return setProblem("Say why these are the same person, for example “same Aadhaar and phone, registered twice”.");
    if (confirmMrn.trim().toUpperCase() !== d.mrn.toUpperCase()) return setProblem(`Type ${d.mrn} to confirm.`);
    setProblem(null);
    merge.mutate(
      { keepPatientId: k.id, mergePatientId: d.id, reason: reason.trim(), confirmMrn: confirmMrn.trim(), keepVersion: k.version, mergeVersion: d.version },
      {
        onSuccess: () => {
          toast(`Merged into ${k.mrn}`);
          router.push(`/patients/${k.id}`);
        },
      },
    );
  };
  const error = problem ?? (merge.error instanceof ApiError ? merge.error.message : merge.error ? "Not merged. Try again." : null);

  return (
    <>
      <PageHeader title="Merge patient records" description="Use when one person was registered twice" />
      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        <table className="w-full text-left">
          <caption className="sr-only">The two records compared</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="w-40 p-3 text-label text-ink-muted">
                Field
              </th>
              <th scope="col" className="p-3">
                <span className="text-label text-ink-muted">Keep</span>
                <div className="font-mono">{k.mrn}</div>
              </th>
              <th scope="col" className="p-3">
                <span className="text-label text-ink-muted">Merge into the kept record</span>
                <div className="font-mono">{d.mrn}</div>
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => {
              const a = row.value(k);
              const b = row.value(d);
              const differs = a !== b && a !== null && b !== null;
              return (
                <tr key={row.label} className="border-b border-border last:border-b-0">
                  <th scope="row" className="p-3 text-label font-normal text-ink-muted">
                    {row.label}
                  </th>
                  <td className="p-3">{a ?? <span className="text-ink-muted">Not recorded</span>}</td>
                  <td className={`p-3 ${differs ? "bg-warning-soft" : ""}`}>
                    {b ?? <span className="text-ink-muted">Not recorded</span>}
                    {differs && <span className="sr-only"> (different)</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div>
        <Button variant="ghost" size="sm" onClick={() => setIds({ keep: ids.merge, merge: ids.keep })}>
          <ArrowLeftRight size={16} aria-hidden /> Keep the other record instead
        </Button>
      </div>

      <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6" aria-label="Merge">
        <Alert tone="warning" title="What merging does">
          Visits, bills, lab orders, medicines, stays, documents, vitals and allergies of {d.mrn} move to {k.mrn}. Empty fields on {k.mrn} are filled from {d.mrn}; nothing
          on {k.mrn} is overwritten. {d.mrn} stops appearing in search but is kept, and opening it leads to {k.mrn}. This cannot be undone from the screen.
        </Alert>
        {error && <Alert tone="critical" title="Not merged">{error}</Alert>}
        <Field label="Why are these the same person?" htmlFor="merge-reason" required>
          <Input id="merge-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </Field>
        <Field label={`Type ${d.mrn} to confirm`} htmlFor="merge-confirm" required>
          <Input id="merge-confirm" value={confirmMrn} onChange={(e) => setConfirmMrn(e.target.value)} className="max-w-72 font-mono uppercase" autoComplete="off" />
        </Field>
        <div>
          <Button variant="danger" onClick={submit} disabled={merge.isPending}>
            {merge.isPending ? "Merging…" : `Merge ${d.mrn} into ${k.mrn}`}
          </Button>
        </div>
      </section>
    </>
  );
}
