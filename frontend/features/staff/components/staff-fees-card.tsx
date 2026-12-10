"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Field, Input } from "@/shared/components/field";
import { ApiError } from "@/shared/lib/api-client";
import { formatMoney, minorToInput, parseMoneyToMinor } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useSetFees } from "../hooks/use-staff";
import { VISIT_TYPE_LABELS, VISIT_TYPES, type StaffProfile, type VisitType } from "../types";

export function StaffFeesCard({ staff, canEdit }: { staff: StaffProfile; canEdit: boolean }) {
  const { hospital } = useSessionInfo();
  const setFees = useSetFees(staff.id);
  const [editing, setEditing] = useState(false);
  const current = (t: VisitType) => staff.fees.find((f) => f.visitType === t)?.feeMinor;
  const [values, setValues] = useState<Record<VisitType, string>>({ NEW: "", FOLLOW_UP: "" });
  const [problem, setProblem] = useState<string | null>(null);

  const start = () => {
    setValues({ NEW: current("NEW") !== undefined ? minorToInput(current("NEW")!) : "", FOLLOW_UP: current("FOLLOW_UP") !== undefined ? minorToInput(current("FOLLOW_UP")!) : "" });
    setProblem(null);
    setEditing(true);
  };

  const save = () => {
    const fees: { visitType: VisitType; feeMinor: number }[] = [];
    for (const t of VISIT_TYPES) {
      if (!values[t].trim()) continue;
      const minor = parseMoneyToMinor(values[t]);
      if (minor === null) return setProblem(`${VISIT_TYPE_LABELS[t]}: enter an amount like 500 or 500.50`);
      fees.push({ visitType: t, feeMinor: minor });
    }
    setFees.mutate({ fees, version: staff.version }, { onSuccess: () => { setEditing(false); toast("Fees saved"); }, onError: (e) => setProblem(e instanceof ApiError ? e.message : "Not saved.") });
  };

  return (
    <Card
      title="Consultation fees"
      description="Charged on OPD bills. A new fee applies to new bills only."
      action={
        canEdit &&
        !editing && (
          <Button variant="ghost" size="sm" onClick={start}>
            <Pencil size={16} aria-hidden /> Edit fees
          </Button>
        )
      }
    >
      {editing ? (
        <div className="flex flex-col gap-4">
          {problem && <Alert tone="critical" title="Not saved">{problem}</Alert>}
          <div className="flex flex-wrap gap-4">
            {VISIT_TYPES.map((t) => (
              <Field key={t} label={`${VISIT_TYPE_LABELS[t]} (₹)`} htmlFor={`fee-${t}`} hint="Leave empty for no fee">
                <Input id={`fee-${t}`} inputMode="decimal" className="max-w-36 font-mono" value={values[t]} onChange={(e) => setValues({ ...values, [t]: e.target.value })} />
              </Field>
            ))}
          </div>
          <div className="flex gap-2">
            <Button onClick={save} disabled={setFees.isPending}>
              {setFees.isPending ? "Saving…" : "Save fees"}
            </Button>
            <Button variant="secondary" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <DetailList>
          {VISIT_TYPES.map((t) => (
            <DetailRow key={t} label={VISIT_TYPE_LABELS[t]}>
              {current(t) !== undefined && <span className="font-mono">{formatMoney(current(t)!, hospital.currency)}</span>}
            </DetailRow>
          ))}
        </DetailList>
      )}
    </Card>
  );
}
