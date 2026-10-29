"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { usePatientSearch } from "@/features/patients";
import { Button } from "@/shared/components/button";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { formatPhone } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useCreateBill } from "../hooks/use-billing";
import { BillEditor } from "./bill-editor";

type Picked = { id: string; mrn: string; fullName: string };

// Find the patient by name, MRN or phone when the bill was not started from their record.
function PatientPicker({ onPick }: { onPick: (patient: Picked) => void }) {
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim());
  const patients = usePatientSearch({ page: 1, pageSize: 8, search: term || undefined });
  return (
    <section aria-label="Choose the patient" className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4 sm:p-6">
      <h2 className="text-section-title">Who is the bill for?</h2>
      <SearchInput label="Find the patient" placeholder="Name, MRN or phone" value={search} onChange={setSearch} />
      {term && (
        <ul aria-label="Patients found" className="flex flex-col divide-y divide-border rounded-sm border border-border">
          {patients.data?.data.length === 0 && <li className="px-3 py-2 text-ink-muted">No patient matches. Register the patient first.</li>}
          {patients.data?.data.map((p) => (
            <li key={p.id}>
              <button type="button" className="flex w-full justify-between gap-3 px-3 py-2 text-left hover:bg-surface-sunken" onClick={() => onPick(p)}>
                <span className="font-medium">{p.fullName}</span>
                <span className="font-mono text-label text-ink-muted">
                  {p.mrn} · {formatPhone(p.phone)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// A new draft bill. Started from a patient's record the page shows their banner (patientHeader);
// from the Bills page the patient is chosen first.
export function NewBillPage({ patientId, patientHeader }: { patientId?: string; patientHeader?: ReactNode }) {
  const router = useRouter();
  const create = useCreateBill();
  const [picked, setPicked] = useState<Picked | null>(null);
  const forPatient = patientId ?? picked?.id;

  return (
    <>
      {patientId && patientHeader}
      <PageHeader title="New bill" description="Saved as a draft. The bill number is given when you finalise it." />
      {!forPatient ? (
        <PatientPicker onPick={setPicked} />
      ) : (
        <>
          {picked && (
            <p className="flex flex-wrap items-center gap-2">
              For <span className="font-semibold">{picked.fullName}</span> <span className="font-mono text-label text-ink-muted">{picked.mrn}</span>
              <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>
                Change patient
              </Button>
            </p>
          )}
          <BillEditor
            submitLabel="Save draft bill"
            submitting={create.isPending}
            onSubmit={(body, { onError }) =>
              create.mutate(
                { ...body, patientId: forPatient },
                {
                  onSuccess: (bill) => {
                    toast("Draft bill saved");
                    router.push(`/billing/${bill.id}`);
                  },
                  onError,
                },
              )
            }
          />
        </>
      )}
    </>
  );
}
