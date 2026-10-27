import type { ButtonHTMLAttributes } from "react";

// Hospital Button. One primary per view; label is a verb plus an object ("Add department").
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "bg-surface text-primary border-border-strong hover:bg-primary-soft",
  ghost: "bg-transparent text-primary hover:bg-primary-soft",
  danger: "bg-critical text-surface hover:opacity-90",
};

export function buttonClass(variant: ButtonVariant = "primary", size: "md" | "sm" = "md") {
  return [
    "inline-flex items-center justify-center gap-2 rounded-sm border border-transparent font-semibold whitespace-nowrap cursor-pointer",
    "disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-muted disabled:border-border",
    size === "md" ? "min-h-10 px-4 text-body" : "min-h-8 px-3 text-label",
    variants[variant],
  ].join(" ");
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "md" | "sm";
}

export function Button({ variant = "primary", size = "md", className = "", type = "button", ...props }: ButtonProps) {
  return <button type={type} className={`${buttonClass(variant, size)} ${className}`} {...props} />;
}
