"use client";

import { useSyncExternalStore } from "react";

// Short confirmations after an action ("Vitals saved"), per the design system: a toast for
// short-lived success, an Alert for anything staff must read or act on. Errors stay inline
// next to the form, never in a toast.
export type ToastTone = "success" | "info";

export interface Toast {
  id: number;
  tone: ToastTone;
  message: string;
}

export const TOAST_VISIBLE_MS = 5000;
const MAX_TOASTS = 3;

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function toast(message: string, tone: ToastTone = "success") {
  const id = nextId++;
  toasts = [...toasts, { id, tone, message }].slice(-MAX_TOASTS);
  emit();
  setTimeout(() => dismissToast(id), TOAST_VISIBLE_MS);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const none: Toast[] = [];

export function useToasts(): Toast[] {
  return useSyncExternalStore(subscribe, () => toasts, () => none);
}
