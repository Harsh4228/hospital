"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";

// Shows a generated temporary password once. It is not stored anywhere readable, so if it is lost
// the only way back is another reset.
export function TemporaryPasswordNotice({ userName, password }: { userName: string; password: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(password).catch(() => undefined);
    setCopied(true);
  };
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="success" title={`Temporary password for ${userName}`}>
        Give it to them in person. They must choose their own password when they log in. This is the only time it is shown.
      </Alert>
      <div className="flex flex-wrap items-center gap-3 rounded-sm border border-border-strong bg-surface-sunken px-4 py-3">
        <span className="font-mono text-vital tracking-wider select-all">{password}</span>
        <Button variant="secondary" size="sm" onClick={copy}>
          {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}
