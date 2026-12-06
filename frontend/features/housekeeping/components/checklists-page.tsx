"use client";

import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { Field, Textarea } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { usePermission } from "@/shared/hooks/use-permission";
import { toast } from "@/shared/lib/toast";
import { useChecklists, useSetChecklist } from "../hooks/use-housekeeping";
import { checklistSchema } from "../schemas/housekeeping-schemas";
import { CLEANING_TYPE_LABELS, type HousekeepingChecklist } from "../types";

function ChecklistCard({ checklist }: { checklist: HousekeepingChecklist }) {
  const canManage = usePermission("housekeeping.manage");
  const save = useSetChecklist();
  const [text, setText] = useState(checklist.items.join("\n"));
  const [error, setError] = useState<string | null>(null);
  const id = `hk-list-${checklist.cleaningType}`;
  const submit = () => {
    const parsed = checklistSchema.safeParse({ items: text });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the list");
    setError(null);
    save.mutate({ type: checklist.cleaningType, items: parsed.data.items, version: checklist.version }, { onSuccess: () => toast("Checklist saved") });
  };
  return (
    <Card title={CLEANING_TYPE_LABELS[checklist.cleaningType]} description={checklist.isDefault ? "Built-in list" : "Set for this branch"}>
      {save.error && (
        <Alert tone="critical" title="Not saved">
          {save.error.message}
        </Alert>
      )}
      {canManage ? (
        <>
          <Field label="Items, one per line" htmlFor={id} error={error ?? undefined}>
            <Textarea id={id} rows={6} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <div>
            <Button onClick={submit} disabled={save.isPending}>
              Save checklist
            </Button>
          </div>
        </>
      ) : (
        <ol className="list-decimal pl-5">
          {checklist.items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function ChecklistsPage() {
  const lists = useChecklists();
  return (
    <>
      <PageHeader title="Cleaning checklists" description="New requests copy the checklist of their type; staff tick every item when they finish." />
      {lists.error && (
        <Alert tone="critical" title="Not loaded">
          {lists.error.message}
        </Alert>
      )}
      {lists.isPending ? (
        <ContentSkeleton />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {lists.data?.map((c) => (
            <ChecklistCard key={`${c.cleaningType}-${c.version ?? 0}`} checklist={c} />
          ))}
        </div>
      )}
    </>
  );
}
