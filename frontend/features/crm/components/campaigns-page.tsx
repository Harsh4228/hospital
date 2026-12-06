"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Send } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select, Textarea } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useCampaigns, useCreateCampaign, useSendCampaignMessage } from "../hooks/use-crm";
import { campaignSchema, campaignToBody, messageSchema, type CampaignFormInput, type CampaignFormValues } from "../schemas/crm-schemas";
import { CAMPAIGN_CHANNELS, CHANNEL_LABELS, type CrmCampaign } from "../types";

function NewCampaignDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateCampaign();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<CampaignFormInput, unknown, CampaignFormValues>({
    resolver: zodResolver(campaignSchema),
    defaultValues: { name: "", channel: "", audience: "", startsOn: "", endsOn: "" },
  });
  const submit = handleSubmit((v) =>
    create.mutate(campaignToBody(v), {
      onSuccess: () => (toast("Campaign added"), onClose()),
      onError: (e) => setFormError(applyApiErrors(e, setError, ["name", "channel", "startsOn", "endsOn"])),
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add campaign"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="campaign-form" disabled={create.isPending}>
            Add campaign
          </Button>
        </>
      }
    >
      <form id="campaign-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="warning" title="Campaign not added">{formError}</Alert>}
        <Field label="Name" htmlFor="camp-name" required error={errors.name?.message}>
          <Input id="camp-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Channel" htmlFor="camp-channel" required error={errors.channel?.message}>
          <Select id="camp-channel" invalid={!!errors.channel} {...register("channel")}>
            <option value="">Choose</option>
            {CAMPAIGN_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABELS[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Audience" htmlFor="camp-audience" hint="Who it is for">
          <Textarea id="camp-audience" rows={2} {...register("audience")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starts on" htmlFor="camp-start" required error={errors.startsOn?.message}>
            <DatePicker id="camp-start" className="font-mono" invalid={!!errors.startsOn} {...register("startsOn")} />
          </Field>
          <Field label="Ends on" htmlFor="camp-end" error={errors.endsOn?.message}>
            <DatePicker id="camp-end" className="font-mono" invalid={!!errors.endsOn} {...register("endsOn")} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

function MessageDialog({ campaign, onClose }: { campaign: CrmCampaign; onClose: () => void }) {
  const send = useSendCampaignMessage(campaign.id);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(messageSchema), defaultValues: { body: "" } });
  const submit = handleSubmit((v) =>
    send.mutate(v, {
      onSuccess: (r) => {
        toast(r.messagingEnabled ? `${r.queued} messages queued` : `${r.queued} messages saved in the outbox (messaging is off)`);
        onClose();
      },
      onError: (e) => setFormError(e.message),
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Send message: ${campaign.name}`}
      description={`One ${CHANNEL_LABELS[campaign.channel]} message to each open enquiry of this campaign (${campaign.leadCount} linked).`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="message-form" disabled={send.isPending}>
            Send message
          </Button>
        </>
      }
    >
      <form id="message-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="warning" title="Not sent">{formError}</Alert>}
        <Field label="Message" htmlFor="msg-body" required error={errors.body?.message}>
          <Textarea id="msg-body" rows={4} invalid={!!errors.body} {...register("body")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function CampaignsPage() {
  const canManage = usePermission("crm.manage");
  const list = useListState();
  const campaigns = useCampaigns(list.query);
  const [creating, setCreating] = useState(false);
  const [messaging, setMessaging] = useState<CrmCampaign | null>(null);

  const columns: Column<CrmCampaign>[] = [
    { key: "name", header: "Campaign", cell: (c) => <span className="font-medium">{c.name}</span> },
    { key: "channel", header: "Channel", cell: (c) => CHANNEL_LABELS[c.channel] },
    { key: "audience", header: "Audience", cell: (c) => c.audience ?? "Not given" },
    { key: "dates", header: "Dates", cell: (c) => <span className="font-mono text-label">{formatDay(c.startsOn)}{c.endsOn ? ` to ${formatDay(c.endsOn)}` : ""}</span> },
    { key: "leads", header: "Enquiries", numeric: true, cell: (c) => c.leadCount },
    { key: "sent", header: "Messages", numeric: true, cell: (c) => c.messagesQueued },
    { key: "active", header: "Status", cell: (c) => <StatusPill tone={c.isActive ? "success" : "neutral"}>{c.isActive ? "Active" : "Ended"}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Health camps and campaigns. SMS and WhatsApp campaigns can message their enquiries through the outbox."
        actions={
          canManage && (
            <Button onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden /> Add campaign
            </Button>
          )
        }
      />
      <DataTable
        caption="Campaigns"
        columns={columns}
        rows={campaigns.data?.data}
        rowKey={(c) => c.id}
        loading={campaigns.isPending}
        busy={campaigns.isPlaceholderData}
        error={campaigns.error?.message}
        emptyMessage="No campaign yet."
        toolbar={<SearchInput label="Find a campaign" placeholder="Name" value={list.search} onChange={list.setSearch} />}
        actions={(c) =>
          canManage && (c.channel === "SMS" || c.channel === "WHATSAPP") ? (
            <Button size="sm" variant="secondary" onClick={() => setMessaging(c)}>
              <Send size={16} aria-hidden /> Send message
            </Button>
          ) : null
        }
        pagination={campaigns.data && { ...campaigns.data.meta, onPageChange: list.setPage }}
      />
      {creating && <NewCampaignDialog onClose={() => setCreating(false)} />}
      {messaging && <MessageDialog campaign={messaging} onClose={() => setMessaging(null)} />}
    </>
  );
}
