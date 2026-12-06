"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarClock, CheckCircle2, ExternalLink, ScanLine } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { PatientHeader } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Textarea } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useRadiologyAction, useRadiologyOrder } from "../hooks/use-radiology";
import {
  addendumSchema,
  cancelSchema,
  localToIso,
  reportSchema,
  scheduleSchema,
  type AddendumFormInput,
  type AddendumFormValues,
  type CancelFormValues,
  type ReportFormValues,
  type ScheduleFormInput,
  type ScheduleFormValues,
} from "../schemas/radiology-schemas";
import { MODALITY_LABELS, PRIORITY_INFO, SOURCE_LABELS, STATUS_INFO, type RadiologyOrder } from "../types";

const ERROR_TITLES: Record<string, string> = {
  SAME_PERSON_VERIFY: "Another radiologist must verify this report",
  STALE_RECORD: "This order changed while you had it open",
  REPORT_RELEASED: "This report is already released",
  INVALID_STATUS_CHANGE: "Not possible at this step",
};

function ActionError({ error, fallback }: { error: Error | null; fallback: string }) {
  if (!error) return null;
  return (
    <Alert tone="critical" title={(error instanceof ApiError && ERROR_TITLES[error.code]) || fallback}>
      {error.message}
    </Alert>
  );
}

function ScheduleDialog({ order, onClose }: { order: RadiologyOrder; onClose: () => void }) {
  const { hospital } = useSessionInfo();
  const act = useRadiologyAction(order);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ScheduleFormInput, unknown, ScheduleFormValues>({ resolver: zodResolver(scheduleSchema), defaultValues: { scheduledAt: "", room: order.scheduledRoom ?? "" } });
  const submit = handleSubmit((v) =>
    act.mutate(
      { action: "schedule", scheduledAt: localToIso(v.scheduledAt, hospital.timezone), room: v.room },
      {
        onSuccess: () => {
          toast("Study scheduled");
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={order.scheduledAt ? "Reschedule study" : "Schedule study"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="rad-schedule-form" disabled={act.isPending}>
            Save slot
          </Button>
        </>
      }
    >
      <form id="rad-schedule-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <ActionError error={act.error} fallback="Not scheduled" />
        <Field label="Date and time" htmlFor="rad-slot" required error={errors.scheduledAt?.message}>
          <DateTimePicker id="rad-slot" className="font-mono" invalid={!!errors.scheduledAt} {...register("scheduledAt")} />
        </Field>
        <Field label="Room or machine (optional)" htmlFor="rad-room">
          <Input id="rad-room" placeholder="e.g. CT 1" {...register("room")} />
        </Field>
      </form>
    </Dialog>
  );
}

function CancelDialog({ order, onClose }: { order: RadiologyOrder; onClose: () => void }) {
  const act = useRadiologyAction(order);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CancelFormValues>({ resolver: zodResolver(cancelSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) =>
    act.mutate(
      { action: "cancel", reason },
      {
        onSuccess: () => {
          toast("Order cancelled");
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Cancel ${order.accessionNumber}?`}
      description="The order is kept with your reason. A walk-in bill must be cancelled in Billing."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep the order
          </Button>
          <Button variant="danger" type="submit" form="rad-cancel-form" disabled={act.isPending}>
            Cancel order
          </Button>
        </>
      }
    >
      <form id="rad-cancel-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        <ActionError error={act.error} fallback="Not cancelled" />
        <Field label="Reason" htmlFor="rad-cancel-reason" required error={errors.reason?.message}>
          <Input id="rad-cancel-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

// Findings and impression. Saving keeps it a draft; a second radiologist verifies and releases.
export function ReportEditor({ order }: { order: RadiologyOrder }) {
  const act = useRadiologyAction(order);
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<ReportFormValues>({
    resolver: zodResolver(reportSchema),
    defaultValues: { findings: order.report?.findings ?? "", impression: order.report?.impression ?? "" },
  });
  const submit = handleSubmit((v) => act.mutate({ action: "report", ...v }, { onSuccess: () => toast("Draft report saved") }));
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4" aria-label="Report">
      <ActionError error={act.error} fallback="Report not saved" />
      <Field label="Findings" htmlFor="rad-findings" required error={errors.findings?.message}>
        <Textarea id="rad-findings" rows={10} invalid={!!errors.findings} {...register("findings")} />
      </Field>
      <Field label="Impression" htmlFor="rad-impression" required error={errors.impression?.message}>
        <Textarea id="rad-impression" rows={4} invalid={!!errors.impression} {...register("impression")} />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" disabled={act.isPending || (!isDirty && !!order.report)}>
          Save draft report
        </Button>
      </div>
    </form>
  );
}

function AddendumForm({ order }: { order: RadiologyOrder }) {
  const act = useRadiologyAction(order);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AddendumFormInput, unknown, AddendumFormValues>({ resolver: zodResolver(addendumSchema), defaultValues: { text: "", reason: "" } });
  const submit = handleSubmit((v) =>
    act.mutate(
      { action: "addendum", ...v },
      {
        onSuccess: () => {
          toast("Addendum added");
          reset();
        },
      },
    ),
  );
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3" aria-label="Addendum">
      <ActionError error={act.error} fallback="Addendum not added" />
      <Field label="Addendum" htmlFor="rad-addendum" required hint="The released report stays as it is; this is added below it" error={errors.text?.message}>
        <Textarea id="rad-addendum" rows={3} invalid={!!errors.text} {...register("text")} />
      </Field>
      <Field label="Reason (optional)" htmlFor="rad-addendum-reason">
        <Input id="rad-addendum-reason" {...register("reason")} />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" variant="secondary" disabled={act.isPending}>
          Add addendum
        </Button>
      </div>
    </form>
  );
}

function ReleasedReport({ order }: { order: RadiologyOrder }) {
  const { hospital } = useSessionInfo();
  const report = order.report!;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-label font-semibold text-ink-muted">Findings</h3>
        <p className="whitespace-pre-wrap">{report.findings}</p>
      </div>
      <div>
        <h3 className="text-label font-semibold text-ink-muted">Impression</h3>
        <p className="whitespace-pre-wrap font-medium">{report.impression}</p>
      </div>
      <p className="text-caption text-ink-muted">
        Reported by {report.reportedBy?.name ?? "Staff"} · Verified by {report.verifiedBy?.name ?? "Staff"} on{" "}
        <span className="font-mono">{formatDateTime(report.verifiedAt, hospital.timezone)}</span>
      </p>
      {order.addenda.length > 0 && (
        <section aria-label="Addenda" className="flex flex-col gap-3 border-t border-border pt-3">
          {order.addenda.map((a) => (
            <div key={a.id}>
              <p className="text-label font-semibold">
                Addendum, <span className="font-mono">{formatDateTime(a.addedAt, hospital.timezone)}</span>, {a.addedBy?.name ?? "Staff"}
              </p>
              <p className="whitespace-pre-wrap">{a.text}</p>
              {a.reason && <p className="text-caption text-ink-muted">Reason: {a.reason}</p>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function OrderView({ order }: { order: RadiologyOrder }) {
  const { hospital } = useSessionInfo();
  const canOrder = usePermission("radiology.orders.create");
  const canWrite = usePermission("radiology.reports.write");
  const canVerify = usePermission("radiology.reports.verify");
  const canWork = canOrder || canWrite;
  const act = useRadiologyAction(order);
  const [dialog, setDialog] = useState<"schedule" | "cancel" | "verify" | null>(null);
  const open = order.status === "ORDERED" || order.status === "SCHEDULED";
  const status = STATUS_INFO[order.status];

  return (
    <div className="flex flex-col gap-6">
      <PatientHeader patientId={order.patient.id} />
      <PageHeader
        title={order.studyName}
        description={`${MODALITY_LABELS[order.modality]} · ${order.accessionNumber}`}
        actions={
          <>
            {order.viewerUrl && (
              <a href={order.viewerUrl} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
                <ExternalLink size={18} aria-hidden /> Open images
              </a>
            )}
            {open && canWork && (
              <Button variant="secondary" onClick={() => setDialog("schedule")}>
                <CalendarClock size={18} aria-hidden /> {order.scheduledAt ? "Reschedule" : "Schedule"}
              </Button>
            )}
            {open && canWork && (
              <Button disabled={act.isPending} onClick={() => act.mutate({ action: "perform", note: null }, { onSuccess: () => toast("Marked as performed") })}>
                <ScanLine size={18} aria-hidden /> Mark performed
              </Button>
            )}
            {open && canOrder && (
              <Button variant="ghost" onClick={() => setDialog("cancel")}>
                Cancel order
              </Button>
            )}
          </>
        }
      />
      {!dialog && <ActionError error={act.error} fallback="Not changed" />}

      <Card title="Order">
        <DetailList>
          <DetailRow label="Status">
            <StatusPill tone={status.tone}>{status.label}</StatusPill>
          </DetailRow>
          <DetailRow label="Priority">
            <StatusPill tone={PRIORITY_INFO[order.priority].tone}>{PRIORITY_INFO[order.priority].label}</StatusPill>
          </DetailRow>
          <DetailRow label="Accession number">
            <span className="font-mono">{order.accessionNumber}</span>
          </DetailRow>
          <DetailRow label="From">{SOURCE_LABELS[order.source]}</DetailRow>
          <DetailRow label="Body part">{order.bodyPart}</DetailRow>
          <DetailRow label="Ordered by">{order.orderingDoctorName}</DetailRow>
          <DetailRow label="Ordered">
            <span className="font-mono">{formatDateTime(order.createdAt, hospital.timezone)}</span>
          </DetailRow>
          <DetailRow label="Clinical notes">{order.clinicalNotes}</DetailRow>
          <DetailRow label="Scheduled">
            {order.scheduledAt && (
              <span>
                <span className="font-mono">{formatDateTime(order.scheduledAt, hospital.timezone)}</span>
                {order.scheduledRoom ? `, ${order.scheduledRoom}` : ""}
              </span>
            )}
          </DetailRow>
          <DetailRow label="Performed">
            {order.performedAt && (
              <span>
                <span className="font-mono">{formatDateTime(order.performedAt, hospital.timezone)}</span>
                {order.performedBy ? ` by ${order.performedBy.name}` : ""}
              </span>
            )}
          </DetailRow>
          {order.status === "CANCELLED" && <DetailRow label="Cancelled because">{order.cancelReason}</DetailRow>}
          {order.billId && (
            <DetailRow label="Bill">
              <Link href={`/billing/${order.billId}`} className="text-primary hover:underline">
                Open bill
              </Link>
            </DetailRow>
          )}
        </DetailList>
      </Card>

      {(order.status === "PERFORMED" || order.status === "REPORTED") && (
        <Card
          title="Report"
          description={order.status === "REPORTED" ? "Draft. Not visible outside radiology until verified." : "Write the findings and impression."}
          action={
            order.status === "REPORTED" &&
            canVerify && (
              <Button onClick={() => setDialog("verify")}>
                <CheckCircle2 size={18} aria-hidden /> Verify and release
              </Button>
            )
          }
        >
          {canWrite ? (
            <ReportEditor key={order.version} order={order} />
          ) : order.report ? (
            <p className="whitespace-pre-wrap">{order.report.impression}</p>
          ) : (
            <p className="text-ink-muted">Not reported yet.</p>
          )}
        </Card>
      )}

      {order.status === "VERIFIED" && order.report && (
        <Card title="Report" description="Released. Corrections are added as an addendum.">
          <ReleasedReport order={order} />
          {canVerify && (
            <div className="mt-4 border-t border-border pt-4">
              <AddendumForm key={order.version} order={order} />
            </div>
          )}
        </Card>
      )}

      {dialog === "schedule" && <ScheduleDialog order={order} onClose={() => setDialog(null)} />}
      {dialog === "cancel" && <CancelDialog order={order} onClose={() => setDialog(null)} />}
      {dialog === "verify" && (
        <Dialog
          open
          onClose={() => setDialog(null)}
          title="Verify and release this report?"
          description="Doctors and the patient's record will see it. After release it cannot be edited, only corrected with an addendum."
          footer={
            <>
              <Button variant="secondary" onClick={() => setDialog(null)}>
                Not yet
              </Button>
              <Button
                disabled={act.isPending}
                onClick={() =>
                  act.mutate(
                    { action: "verify" },
                    {
                      onSuccess: () => {
                        toast("Report released");
                        setDialog(null);
                      },
                    },
                  )
                }
              >
                Release report
              </Button>
            </>
          }
        >
          <ActionError error={act.error} fallback="Not released" />
        </Dialog>
      )}
    </div>
  );
}

export function RadiologyOrderPage({ orderId }: { orderId: string }) {
  const order = useRadiologyOrder(orderId);
  const showLoading = useMinimumLoading(order.isPending);
  if (order.isError) {
    return (
      <Alert tone="critical" title="Imaging order could not load">
        {order.error.message}
      </Alert>
    );
  }
  if (showLoading || !order.data) return <PageSkeleton variant="patient" />;
  return <OrderView order={order.data} />;
}
