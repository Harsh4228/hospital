"use client";

import { Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { usePermission } from "@/shared/hooks/use-permission";
import { useAiStatus } from "../hooks/use-ai";

// The frame every AI draft panel shares: hidden without ai.use, "AI helpers are off" while the
// switch is off (or nothing at all with hideWhenOff), a generate button, and the review warning.
export function AiDraftShell({
  title,
  description,
  hideWhenOff = false,
  generateLabel,
  onGenerate,
  pending,
  error,
  hasDraft,
  canGenerate = true,
  controls,
  children,
}: {
  title: string;
  description: string;
  hideWhenOff?: boolean;
  generateLabel: string;
  onGenerate: () => void;
  pending: boolean;
  error: string | null;
  hasDraft: boolean;
  canGenerate?: boolean;
  controls?: ReactNode;
  children?: ReactNode;
}) {
  const canUse = usePermission("ai.use");
  const status = useAiStatus();
  if (!canUse) return null;
  if (status.isPending) return null;
  if (!status.data?.enabled) {
    if (hideWhenOff) return null;
    return (
      <Card title={title}>
        <Alert tone="info" title="AI helpers are off">
          An admin can turn them on. Until then, write this yourself.
        </Alert>
      </Card>
    );
  }
  return (
    <Card
      title={title}
      description={description}
      action={
        <Button variant="secondary" size="sm" onClick={onGenerate} disabled={pending || !canGenerate}>
          <Sparkles size={16} aria-hidden /> {pending ? "Drafting…" : generateLabel}
        </Button>
      }
    >
      {controls}
      {error && (
        <Alert tone="warning" title="No draft made">
          {error}
        </Alert>
      )}
      {hasDraft && (
        <>
          <Alert tone="info" title="AI draft: check every line">
            Nothing is saved until you accept it and then save the form yourself.
          </Alert>
          {children}
        </>
      )}
    </Card>
  );
}
