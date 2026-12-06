import { ChevronDown } from "lucide-react";
import type { InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

// Hospital Field: label above, input, then a hint or an error. Labels never sit inside inputs.
interface FieldProps {
  label: string;
  htmlFor: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}

export function Field({ label, htmlFor, required, hint, error, className = "", children }: FieldProps) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={htmlFor} className="text-label font-medium text-ink">
        {label}
        {required && <span className="text-critical"> *</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-label font-medium text-critical">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-caption text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

// The box of every text control (Input, Select, Combobox), so they line up in a form.
export const controlClass = (invalid: boolean) =>
  [
    "h-10 w-full rounded-sm bg-surface px-3 text-body text-ink",
    "disabled:bg-surface-sunken disabled:text-ink-muted",
    invalid ? "border-2 border-critical" : "border border-border-strong",
  ].join(" ");

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function Input({ invalid = false, className = "", ...props }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      aria-describedby={invalid && props.id ? `${props.id}-error` : undefined}
      className={`${controlClass(invalid)} ${className}`}
      {...props}
    />
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  ref?: Ref<HTMLSelectElement>;
}

// A native select for short fixed lists (status, gender, payment mode). For long or searched lists
// (doctors, services, tariffs, companies) use Combobox from combobox.tsx.
//
//   <Select id="pay-mode" invalid={!!errors.mode} {...register("mode")}>...</Select>
//
// `className` sizes the control (max-w-48, font-mono); it goes on the wrapper, which also holds the
// chevron. The yellow/teal focus ring comes from globals.css, the same as Input.
export function Select({ invalid = false, className = "", children, ...props }: SelectProps) {
  return (
    <div className={`relative w-full ${className}`}>
      <select
        aria-invalid={invalid || undefined}
        aria-describedby={invalid && props.id ? `${props.id}-error` : undefined}
        className={`${controlClass(invalid)} cursor-pointer appearance-none pr-9 disabled:cursor-not-allowed`}
        {...props}
      >
        {children}
      </select>
      <ChevronDown size={16} aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-muted" />
    </div>
  );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}

// Several lines of text: notes, findings, operative notes. Grows with the Field like Input.
export function Textarea({ invalid = false, className = "", rows = 4, ...props }: TextareaProps) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      aria-describedby={invalid && props.id ? `${props.id}-error` : undefined}
      rows={rows}
      className={`${controlClass(invalid).replace("h-10 ", "")} py-2 ${className}`}
      {...props}
    />
  );
}

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: ReactNode;
  description?: string;
}

export function Checkbox({ label, description, id, className = "", ...props }: CheckboxProps) {
  return (
    <label htmlFor={id} className={`flex items-start gap-3 has-disabled:opacity-60 ${className}`}>
      <input id={id} type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" {...props} />
      <span className="flex flex-col">
        <span className="text-body text-ink">{label}</span>
        {description && <span className="text-caption text-ink-muted">{description}</span>}
      </span>
    </label>
  );
}
