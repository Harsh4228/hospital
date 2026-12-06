"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { toast } from "@/shared/lib/toast";
import { useCreateChamber, useMortuaryBoard, useUpdateChamber } from "../hooks/use-mortuary";
import { CHAMBER_STATUS, type MortuaryChamber } from "../types";

const chamberSchema = z.object({ code: z.string().trim().min(1, "Enter the chamber code").max(20), note: z.string().trim().max(300).transform((v) => v || null) });

function AddChamberDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateChamber();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof chamberSchema>, unknown, z.output<typeof chamberSchema>>({ resolver: zodResolver(chamberSchema), defaultValues: { code: "", note: "" } });
  const submit = handleSubmit((v) =>
    create.mutate(v, {
      onSuccess: (c) => {
        toast(`Chamber ${c.code} added`);
        onClose();
      },
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add a cold chamber"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="chamber-form" disabled={create.isPending}>
            Add chamber
          </Button>
        </>
      }
    >
      <form id="chamber-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {create.error && (
          <Alert tone="critical" title="Not added">
            {create.error.message}
          </Alert>
        )}
        <Field label="Code" htmlFor="chamber-code" required error={errors.code?.message} hint="e.g. CH-01">
          <Input id="chamber-code" className="font-mono" invalid={!!errors.code} {...register("code")} />
        </Field>
        <Field label="Note (optional)" htmlFor="chamber-note">
          <Input id="chamber-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

function ChamberCard({ chamber, canManage }: { chamber: MortuaryChamber; canManage: boolean }) {
  const update = useUpdateChamber();
  const status = CHAMBER_STATUS[chamber.status];
  const o = chamber.occupant;
  const toggle = () =>
    update.mutate(
      { id: chamber.id, version: chamber.version, code: chamber.code, maintenance: chamber.status !== "MAINTENANCE", note: chamber.note },
      { onSuccess: (c) => toast(`Chamber ${c.code} is ${CHAMBER_STATUS[c.status].label.toLowerCase()}`) },
    );
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono font-semibold">{chamber.code}</span>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
      </div>
      {o ? (
        <Link href={`/mortuary/cases/${o.caseId}`} className="flex flex-col gap-1 hover:underline">
          <span className="font-semibold">{o.displayName}</span>
          <span className="font-mono text-label text-ink-muted">{o.caseNumber}</span>
          <span className="text-label">
            {o.daysInStorage} {o.daysInStorage === 1 ? "day" : "days"} in storage
          </span>
          <span className="flex flex-wrap gap-1">
            {o.isMlc && <StatusPill tone="warning">MLC</StatusPill>}
            {o.postMortemRequested && <StatusPill tone={o.postMortemDone ? "success" : "warning"}>{o.postMortemDone ? "Post-mortem done" : "Post-mortem pending"}</StatusPill>}
          </span>
        </Link>
      ) : (
        <span className="text-label text-ink-muted">{chamber.note ?? "Empty"}</span>
      )}
      {update.error && <span className="text-label text-critical">{update.error.message}</span>}
      {canManage && chamber.status !== "OCCUPIED" && (
        <Button variant="ghost" size="sm" onClick={toggle} disabled={update.isPending}>
          {chamber.status === "MAINTENANCE" ? "Mark as free" : "Put into maintenance"}
        </Button>
      )}
    </li>
  );
}

// The mortuary board: every cold chamber, who is in it and for how many days.
export function MortuaryBoardPage() {
  const board = useMortuaryBoard();
  const canManage = usePermission("mortuary.manage");
  const [adding, setAdding] = useState(false);
  const chambers = board.data ?? [];
  const occupied = chambers.filter((c) => c.status === "OCCUPIED").length;
  return (
    <>
      <PageHeader
        title="Mortuary board"
        description={board.data ? `${occupied} of ${chambers.length} chambers occupied` : "Cold chambers and who is in each"}
        actions={
          canManage && (
            <Button onClick={() => setAdding(true)}>
              <Plus size={18} aria-hidden /> Add chamber
            </Button>
          )
        }
      />
      {board.isPending ? (
        <ContentSkeleton />
      ) : board.isError ? (
        <Alert tone="warning" title="The board did not load">
          {board.error.message}
        </Alert>
      ) : chambers.length === 0 ? (
        <Alert tone="info" title="No chambers yet">
          Add the cold chambers to start admitting bodies.
        </Alert>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {chambers.map((c) => (
            <ChamberCard key={c.id} chamber={c} canManage={canManage} />
          ))}
        </ul>
      )}
      {adding && <AddChamberDialog onClose={() => setAdding(false)} />}
    </>
  );
}
