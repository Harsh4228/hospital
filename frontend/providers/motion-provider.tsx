"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

// Every Framer Motion component in the app follows the user's system setting: with reduced
// motion on, things appear in place instead of moving (decision 0013).
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
