"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Combobox } from "@/shared/components/combobox";
import { Dialog } from "@/shared/components/dialog";
import { Field, Textarea } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { Pagination } from "@/shared/components/pagination";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime, formatDay } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAcknowledgeHandover, useAdmissionHandovers, useCreateHandover, useHandoverReceivers, useUpdateHandover } from "../hooks/use-nursing";
import { handoverSchema, toHandoverBody, type HandoverFormValues } from "../schemas/nursing-schemas";
import { HANDOVER_STATUS, SHIFT_LABELS, type NursingHandover } from "../types";

const SBAR: { name: "situation" | "background" | "assessment" | "recommendation"; letter: string; label: string; hint: string }[] = [
  { name: "situation", letter: "S", label: "Situation", hint: "What is happening with the patient now" },
  { name: "background", letter: "B", label: "Background", hint: "Diagnosis, surgery, allergies, lines and drains" },
  { name: "assessment", letter: "A", label: "Assessment", hint: "Vitals trend, pain, intake and output, concerns" },
  { name: "recommendation", letter: "R", label: "Recommendation", hint: "What the next nurse must do or watch" },
];

// Write a new handover, or change one not yet acknowledged.
function HandoverDialog({ admissionId, editing, onClose }: { admissionId: string; editing: NursingHandover | null; onClose: () => void }) {
  const create = useCreateHandover(admissionId);
  const update = useUpdateHandover();
  const receivers = useHandoverReceivers();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<HandoverFormValues>({
    resolver: zodResolver(handoverSchema),
    defaultValues: editing
      ? { receivedById: editing.receivedBy.id, situation: editing.situation, background: editing.background, assessment: editing.assessment, recommendation: editing.recommendation }
      : { receivedById: "", situation: "", background: "", assessment: "", recommendation: "" },
  });
  const pending = create.isPending || update.isPending;
  const fields = ["receivedById", ...SBAR.map((s) => s.name)];

  const submit = handleSubmit((values) => {
    setFormError(null);
    const onError = (error: unknown) => setFormError(applyApiErrors(error, setError, fields));
    if (editing) {
      update.mutate({ handover: editing, body: toHandoverBody(values) }, { onSuccess: () => (toast("Handover changed"), onClose()), onError });
    } else {
      create.mutate(toHandoverBody(values), { onSuccess: () => (toast("Handover written"), onClose()), onError });
    }
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={editing ? "Change handover" : "Write handover"}
      description={editing ? `${SHIFT_LABELS[editing.shift]} shift, ${formatDay(editing.shiftDate)}. It can be changed until it is acknowledged.` : "For the shift running now. The nurse taking over acknowledges it once they have read it."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="handover-form" disabled={pending}>
            {editing ? "Save changes" : "Hand over"}
          </Button>
        </>
      }
    >
      <form id="handover-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Handover not saved">
            {formError}
          </Alert>
        )}
        <Field label="Taken over by" htmlFor="handover-receiver" required error={errors.receivedById?.message} hint="The nurse coming on duty">
          <Controller
            control={control}
            name="receivedById"
            render={({ field }) => (
              <Combobox
                id="handover-receiver"
                invalid={!!errors.receivedById}
                loading={receivers.isPending}
                options={(receivers.data ?? []).map((r) => ({ value: r.id, label: r.name }))}
                selectedLabel={editing?.receivedBy.name}
                emptyMessage={receivers.isError ? "The list of nurses could not load. Close and try again." : "No other nurse on this branch can take a handover."}
                {...field}
              />
            )}
          />
        </Field>
        {SBAR.map((s) => (
          <Field key={s.name} label={`${s.letter} · ${s.label}`} htmlFor={`handover-${s.name}`} required hint={s.hint} error={errors[s.name]?.message}>
            <Textarea id={`handover-${s.name}`} rows={3} maxLength={2000} invalid={!!errors[s.name]} {...register(s.name)} />
          </Field>
        ))}
      </form>
    </Dialog>
  );
}

function HandoverCard({ h, onEdit }: { h: NursingHandover; onEdit: (h: NursingHandover) => void }) {
  const { hospital, userId } = useSessionInfo();
  const canManage = usePermission("nursing.handover.manage");
  const ack = useAcknowledgeHandover();
  const status = HANDOVER_STATUS[h.status];
  return (
    <article className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4" aria-label={`${SHIFT_LABELS[h.shift]} handover, ${formatDay(h.shiftDate)}`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-body font-semibold">
          {SHIFT_LABELS[h.shift]} · <span className="font-mono">{formatDay(h.shiftDate)}</span>
        </h2>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
        <span className="text-label text-ink-muted">
          {h.handedBy.name} to {h.receivedBy.name} · bed <span className="font-mono">{h.bedCode}</span>
        </span>
        <span className="ml-auto flex gap-1">
          {canManage && h.status === "WAITING" && h.handedBy.id === userId && (
            <Button size="sm" variant="ghost" onClick={() => onEdit(h)}>
              Change handover
            </Button>
          )}
          {canManage && h.status === "WAITING" && h.receivedBy.id === userId && (
            <Button size="sm" disabled={ack.isPending} onClick={() => ack.mutate(h, { onSuccess: () => toast("Handover acknowledged") })}>
              Acknowledge
            </Button>
          )}
        </span>
      </header>
      {ack.error && (
        <Alert tone="warning" title="Not acknowledged">
          {ack.error.message}
        </Alert>
      )}
      <dl className="grid gap-3 sm:grid-cols-2">
        {SBAR.map((s) => (
          <div key={s.name} className="flex flex-col gap-1">
            <dt className="text-label font-semibold text-ink-muted">
              {s.letter} · {s.label}
            </dt>
            <dd className="whitespace-pre-line">{h[s.name]}</dd>
          </div>
        ))}
      </dl>
      <footer className="text-caption text-ink-muted">
        Written <span className="font-mono">{formatDateTime(h.createdAt, hospital.timezone)}</span>
        {h.acknowledgedAt && (
          <>
            {" "}
            · acknowledged <span className="font-mono">{formatDateTime(h.acknowledgedAt, hospital.timezone)}</span>
          </>
        )}
      </footer>
    </article>
  );
}

// Every shift handover of one admission, newest first, under the patient banner. `banner` is the
// sticky PatientBanner (patients feature), composed by the page so it shows before any handover.
export function AdmissionHandoverPage({ admissionId, banner }: { admissionId: string; banner?: ReactNode }) {
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState<NursingHandover | null>(null);
  const canManage = usePermission("nursing.handover.manage");
  const list = useAdmissionHandovers(admissionId, page);

  if (list.isPending)
    return (
      <div className="flex flex-col gap-6">
        {banner}
        <ContentSkeleton />
      </div>
    );
  if (list.isError)
    return (
      <div className="flex flex-col gap-6">
        {banner}
        <Alert tone="warning" title="Handovers could not load">
          {list.error.message}
        </Alert>
      </div>
    );

  const rows = list.data.data;
  const first = rows[0];
  return (
    <div className="flex flex-col gap-6">
      {banner}
      <PageHeader
        title="Shift handover"
        description={first ? `${first.wardName}, bed ${first.bedCode}` : "SBAR handover between shifts"}
        actions={
          canManage ? (
            <Button onClick={() => setWriting(true)}>
              <Plus size={18} aria-hidden /> Write handover
            </Button>
          ) : undefined
        }
      />
      {rows.length === 0 ? (
        <div className="rounded-md border border-border p-8 text-center text-ink-muted">No handover written for this stay yet.{canManage ? " Use Write handover at the end of your shift." : ""}</div>
      ) : (
        <div className="flex flex-col gap-4">
          {rows.map((h) => (
            <HandoverCard key={h.id} h={h} onEdit={setEditing} />
          ))}
          <Pagination page={list.data.meta.page} pageSize={list.data.meta.pageSize} total={list.data.meta.total} onPageChange={setPage} />
        </div>
      )}
      {(writing || editing) && (
        <HandoverDialog
          key={editing?.id ?? "new"}
          admissionId={admissionId}
          editing={editing}
          onClose={() => {
            setWriting(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
