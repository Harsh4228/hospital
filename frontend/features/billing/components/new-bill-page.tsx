"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { PatientPicker, type PickedPatient } from "@/features/patients";
import { Button } from "@/shared/components/button";
import { PageHeader } from "@/shared/components/page-header";
import { toast } from "@/shared/lib/toast";
import { useCreateBill } from "../hooks/use-billing";
import { BillEditor } from "./bill-editor";

// A new draft bill. Started from a patient's record the page shows their banner (patientHeader);
// from the Bills page the patient is chosen first.
export function NewBillPage({ patientId, patientHeader }: { patientId?: string; patientHeader?: ReactNode }) {
  const router = useRouter();
  const create = useCreateBill();
  const [picked, setPicked] = useState<PickedPatient | null>(null);
  const forPatient = patientId ?? picked?.id;

  return (
    <>
      {patientId && patientHeader}
      <PageHeader title="New bill" description="Saved as a draft. The bill number is given when you finalise it." />
      {!forPatient ? (
        <PatientPicker title="Who is the bill for?" onPick={setPicked} />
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
