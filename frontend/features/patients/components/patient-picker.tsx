"use client";

import { useState } from "react";
import { SearchInput } from "@/shared/components/search-input";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { formatPhone } from "@/shared/lib/format";
import { usePatientSearch } from "../hooks/use-patients";

export interface PickedPatient {
  id: string;
  mrn: string;
  fullName: string;
  gender?: string;
}

// Find a patient by name, MRN or phone and pick one, for screens that start without a patient
// (a new bill, a booking).
export function PatientPicker({ title, onPick }: { title: string; onPick: (patient: PickedPatient) => void }) {
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim());
  const patients = usePatientSearch({ page: 1, pageSize: 8, search: term || undefined });
  return (
    <section aria-label={title} className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4 sm:p-6">
      <h2 className="text-section-title">{title}</h2>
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
