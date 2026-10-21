import type { ReactNode } from "react";

// Page title row: title, a short context line, and the one primary action on the right.
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h1 className="text-page-title">{title}</h1>
      {description && <span className="text-ink-muted">{description}</span>}
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
