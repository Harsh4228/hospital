"use client";

import { ArrowLeft, LayoutDashboard } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { buttonClass } from "./button";

// NotFoundView: the "page not found" screen (app/not-found.tsx). The 404 drops in, its zero
// beats like a heart, and a flat ECG line keeps trying to find a pulse. Framer Motion, so it
// stays still under reduced motion (MotionProvider).
export function NotFoundView() {
  const digits = ["4", "0", "4"];
  return (
    <main className="grid min-h-full place-items-center bg-ground px-4 py-16">
      <div className="flex w-full max-w-xl flex-col items-center gap-6 text-center">
        <div aria-hidden className="flex items-end gap-2 font-mono text-[96px] leading-none font-medium text-primary sm:text-[128px]">
          {digits.map((digit, i) => (
            <motion.span
              key={i}
              initial={{ y: -80, opacity: 0, rotate: i === 1 ? 0 : i === 0 ? -12 : 12 }}
              animate={{ y: 0, opacity: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 14, delay: 0.1 + i * 0.12 }}
              className="inline-block"
            >
              {i === 1 ? (
                <motion.span
                  className="inline-block"
                  animate={{ scale: [1, 1.14, 1, 1.07, 1] }}
                  transition={{ duration: 1.2, repeat: Infinity, repeatDelay: 0.4, delay: 0.8 }}
                >
                  {digit}
                </motion.span>
              ) : (
                digit
              )}
            </motion.span>
          ))}
        </div>

        {/* Flat line, then a hopeful blip, over and over. */}
        <svg aria-hidden viewBox="0 0 300 40" className="h-10 w-full max-w-sm text-primary">
          <motion.path
            d="M0 20h120l6-10 8 22 8-26 8 24 6-10h144"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0.4 }}
            animate={{ pathLength: [0, 1, 1], opacity: [0.4, 1, 0] }}
            transition={{ duration: 2.4, times: [0, 0.6, 1], repeat: Infinity, ease: "easeInOut" }}
          />
        </svg>

        <motion.div
          className="flex flex-col items-center gap-2"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5, duration: 0.5 }}
        >
          <h1 className="text-page-title text-ink">We could not find that page</h1>
          <p className="max-w-[46ch] text-ink-muted">
            The link may be old, or the page may have moved. Check the address, or go back to where you started.
          </p>
        </motion.div>

        <motion.div
          className="flex flex-wrap justify-center gap-3"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.65, duration: 0.5 }}
        >
          <Link href="/" className={buttonClass("secondary")}>
            <ArrowLeft size={18} aria-hidden /> Go to the home page
          </Link>
          <Link href="/dashboard" className={buttonClass("primary")}>
            <LayoutDashboard size={18} aria-hidden /> Open the staff dashboard
          </Link>
        </motion.div>
      </div>
    </main>
  );
}
