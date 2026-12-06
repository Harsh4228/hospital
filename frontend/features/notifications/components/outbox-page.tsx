"use client";

import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill, type Tone } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useOutboundMessages, useResendOutbound } from "../hooks/use-notifications";
import type { OutboundMessage, OutboundStatus } from "../types";

const STATUS: Record<OutboundStatus, { label: string; tone: Tone }> = {
  QUEUED: { label: "Sending", tone: "info" },
  SENT: { label: "Sent", tone: "success" },
  // A message a patient was owed and did not get: needs someone to act.
  FAILED: { label: "Failed", tone: "warning" },
  NOT_SENT_DISABLED: { label: "Not sent (messaging off)", tone: "neutral" },
};

const TEMPLATE_LABELS: Record<string, string> = {
  APPOINTMENT_BOOKED: "Appointment booked",
  APPOINTMENT_MOVED: "Appointment moved",
  APPOINTMENT_CANCELLED: "Appointment cancelled",
  APPOINTMENT_REMINDER: "Appointment reminder",
  REPORT_READY: "Report ready",
  BILL_RECEIPT: "Bill receipt",
  CAMPAIGN: "Campaign",
};

const CHANNEL_LABELS = { SMS: "SMS", WHATSAPP: "WhatsApp", EMAIL: "Email" } as const;

// Every SMS, WhatsApp and email the hospital sends a patient, stored before it is sent. While no
// provider is connected they are kept as "not sent", so the desk can see what patients were not told.
export function OutboxPage() {
  const list = useListState({ filters: { status: "" } });
  const messages = useOutboundMessages({ page: list.page, pageSize: 25, status: (list.filters.status || undefined) as OutboundStatus | undefined });
  const resend = useResendOutbound();
  const enabled = messages.data?.messagingEnabled;

  const columns: Column<OutboundMessage>[] = [
    { key: "when", header: "Queued", cell: (m) => <span className="font-mono whitespace-nowrap">{formatDateTime(m.createdAt)}</span> },
    {
      key: "what",
      header: "Message",
      cell: (m) => (
        <span className="flex max-w-xl flex-col gap-1">
          <span className="font-medium">{TEMPLATE_LABELS[m.template] ?? m.template}</span>
          <span className="text-label text-ink-muted">{m.body}</span>
        </span>
      ),
    },
    {
      key: "to",
      header: "To",
      cell: (m) => (
        <span className="flex flex-col whitespace-nowrap">
          <span className="font-mono">{m.recipient}</span>
          <span className="text-caption text-ink-muted">{CHANNEL_LABELS[m.channel]}</span>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (m) => (
        <span className="flex flex-col items-start gap-1">
          <StatusPill tone={STATUS[m.status].tone}>{STATUS[m.status].label}</StatusPill>
          {m.sentAt && <span className="font-mono text-caption text-ink-muted">{formatDateTime(m.sentAt)}</span>}
          {m.error && <span className="text-caption text-ink-muted">{m.error}</span>}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Messages to patients" description="SMS, WhatsApp and email sent by the hospital, newest first. Phone numbers are partly hidden." />
      {enabled === false && (
        <Alert tone="info" title="Messaging is not connected">
          Messages are saved here but not sent. Once IT connects an SMS or WhatsApp provider, failed and unsent messages can be sent from this page.
        </Alert>
      )}
      {resend.error && (
        <Alert tone="warning" title="Not sent">
          {resend.error.message}
        </Alert>
      )}
      <DataTable
        caption="Messages to patients"
        columns={columns}
        rows={messages.data?.data}
        rowKey={(m) => m.id}
        loading={messages.isPending}
        busy={messages.isPlaceholderData}
        error={messages.error?.message}
        emptyMessage={list.filters.status ? "No message has this status." : "No messages yet. Booking confirmations and reminders appear here."}
        toolbar={
          <Field label="Status" htmlFor="outbox-status">
            <Select id="outbox-status" className="max-w-56" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="">Any status</option>
              {(Object.keys(STATUS) as OutboundStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS[s].label}
                </option>
              ))}
            </Select>
          </Field>
        }
        actions={(m) =>
          enabled && m.status !== "SENT" && m.status !== "QUEUED" ? (
            <Button size="sm" variant="secondary" disabled={resend.isPending} onClick={() => resend.mutate(m.id, { onSuccess: () => toast("Message sent again") })}>
              Send again
            </Button>
          ) : null
        }
        pagination={messages.data && { ...messages.data.meta, onPageChange: list.setPage }}
      />
    </>
  );
}
