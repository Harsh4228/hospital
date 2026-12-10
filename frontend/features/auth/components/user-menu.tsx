"use client";

import { BookOpen, CircleUser, KeyRound, LogOut, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { initials } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { applyTheme, useTheme } from "@/shared/lib/theme";
import { useLogout } from "../hooks/use-auth";

const itemClass = "flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-[14px] text-ink hover:bg-surface-sunken";

// Avatar menu in the top bar: who is logged in, the night-shift theme, password, log out.
export function UserMenu() {
  const router = useRouter();
  const { userName, roleName } = useSessionInfo();
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const toggleTheme = () => {
    applyTheme(theme === "dark" ? "light" : "dark");
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-2 rounded-sm p-1 hover:bg-surface-sunken"
      >
        <span className="hidden text-right sm:block">
          <span className="block text-label font-medium">{userName}</span>
          <span className="block text-caption text-ink-muted">{roleName}</span>
        </span>
        <span aria-hidden className="grid size-8 place-items-center rounded-pill bg-primary-soft text-caption font-semibold text-primary">
          {initials(userName)}
        </span>
        <span className="sr-only">Account menu for {userName}</span>
      </button>

      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-60 rounded-md border border-border bg-surface p-1 shadow-overlay">
          <div className="border-b border-border px-3 py-2 sm:hidden">
            <div className="text-label font-medium">{userName}</div>
            <div className="text-caption text-ink-muted">{roleName}</div>
          </div>
          <button type="button" role="menuitem" className={itemClass} onClick={toggleTheme}>
            {theme === "dark" ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
            {theme === "dark" ? "Day theme" : "Night-shift theme"}
          </button>
          <Link href="/account" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
            <CircleUser size={18} aria-hidden /> My account
          </Link>
          <Link href="/guide" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
            <BookOpen size={18} aria-hidden /> System guide
          </Link>
          <Link href="/change-password" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
            <KeyRound size={18} aria-hidden /> Change password
          </Link>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            disabled={logout.isPending}
            onClick={() => logout.mutate(undefined, { onSettled: () => router.replace("/login") })}
          >
            <LogOut size={18} aria-hidden /> Log out
          </button>
        </div>
      )}
    </div>
  );
}
