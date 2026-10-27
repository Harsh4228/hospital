"use client";

import { useEffect, useState } from "react";
import styles from "./healing-loader.module.scss";

// HealingLoader: Hospital's own loading animation. A patient rests in bed while the IV drips,
// the monitor traces a heartbeat and small hearts and plus signs rise as they heal. A nurse at
// the head of the bed shifts her weight, writes notes on her clipboard and glances at the monitor.
// Colours come from the design tokens, so it follows the night-shift theme. With animations
// turned off (reduced motion) the scene stays still and only the words say it is loading.
//
//   <HealingLoader />                     large, with rotating messages (app start)
//   <HealingLoader size="sm" />           small, for a table or a card
//   <HealingLoader label="Saving bill" />  your own words
export type HealingLoaderSize = "sm" | "md" | "lg";

const MESSAGES = ["Checking vitals…", "Preparing the ward…", "Warming up the stethoscope…", "Reading the chart…", "Almost there…"];
const MESSAGE_MS = 1800;

// Cycles through the friendly messages while the large loader is on screen.
function useRotatingMessage(enabled: boolean) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % MESSAGES.length), MESSAGE_MS);
    return () => clearInterval(timer);
  }, [enabled]);
  return MESSAGES[index]!;
}

export function HealingLoader({ size = "md", label }: { size?: HealingLoaderSize; label?: string }) {
  const rotating = useRotatingMessage(size === "lg" && !label);
  const text = label ?? (size === "lg" ? rotating : "Loading…");

  return (
    <div role="status" className={`${styles.loader} ${styles[size]}`}>
      <svg viewBox="-44 0 284 160" aria-hidden className={styles.scene}>
        {/* Nurse at the head of the bed, writing on a clipboard */}
        <g className={styles.nurse}>
          <rect x="-29" y="118" width="7" height="20" rx="3" className={styles.scrubs} />
          <rect x="-17" y="118" width="7" height="20" rx="3" className={styles.scrubs} />
          <rect x="-31" y="82" width="25" height="42" rx="9" className={styles.scrubs} />
          <path d="M-24 84l5.5 7 5.5-7" className={styles.collar} />
          <g className={styles.nurseHead}>
            <circle cx="-18.5" cy="70" r="9.5" className={styles.nurseFace} />
            <path d="M-28 66.5c1-8 18-8 19 0v1.5h-19z" className={styles.cap} />
            <path d="M-19.8 61.5h2.6v1.7h1.7v2.6h-1.7v1.7h-2.6v-1.7h-1.7v-2.6h1.7z" className={styles.capCross} />
            <circle cx="-14" cy="70.5" r="1.2" className={styles.nurseEye} />
            <path d="M-15.5 74.5q1.6 1.2 3 0" className={styles.nurseSmile} />
          </g>
          <rect x="-8" y="88" width="15" height="19" rx="2" className={styles.clipboard} />
          <rect x="-3.5" y="86.5" width="6" height="3" rx="1" className={styles.clip} />
          <path d="M-5 94h9M-5 98h9M-5 102h6" pathLength={100} className={styles.notes} />
          <g className={styles.pen}>
            <path d="M-14 89c4 4 8 6 12 7" className={styles.arm} />
            <path d="M-2.5 96.5l4-4" className={styles.penLine} />
          </g>
        </g>

        {/* Heart monitor on the wall */}
        <g className={styles.monitor}>
          <rect x="70" y="10" width="92" height="46" rx="6" className={styles.monitorScreen} />
          <path d="M78 34h18l5-11 6 22 6-26 6 22 4-7h31" pathLength={100} className={styles.ecg} />
          <text x="154" y="22" textAnchor="end" className={styles.bpm}>
            72
          </text>
          <path d="M134 18.5a2.6 2.6 0 0 0-3.8 3.4l3.8 3.6 3.8-3.6a2.6 2.6 0 0 0-3.8-3.4z" className={styles.monitorHeart} />
        </g>

        {/* IV stand, bag, drip and tube to the patient's arm */}
        <g className={styles.drip}>
          <line x1="204" y1="42" x2="204" y2="136" className={styles.pole} />
          <line x1="194" y1="136" x2="214" y2="136" className={styles.pole} />
          <rect x="194" y="44" width="20" height="26" rx="5" className={styles.bag} />
          <rect x="196" y="56" width="16" height="12" rx="3" className={styles.fluid} />
          <rect x="201" y="72" width="6" height="9" rx="2" className={styles.chamber} />
          <circle cx="204" cy="73" r="1.6" className={styles.drop} />
          <path d="M204 81c0 22-22 14-44 12" className={styles.tube} />
        </g>

        {/* Bed */}
        <g className={styles.bed}>
          <rect x="30" y="76" width="9" height="62" rx="3" className={styles.frame} />
          <rect x="34" y="100" width="150" height="9" rx="3" className={styles.frame} />
          <rect x="44" y="109" width="5" height="25" className={styles.frame} />
          <rect x="168" y="109" width="5" height="25" className={styles.frame} />
          <circle cx="46.5" cy="137" r="3.5" className={styles.wheel} />
          <circle cx="170.5" cy="137" r="3.5" className={styles.wheel} />
          <line x1="20" y1="141" x2="222" y2="141" className={styles.floor} />
        </g>

        {/* Patient: pillow, head, and a blanket that rises and falls with each breath */}
        <g className={styles.patient}>
          <ellipse cx="60" cy="94" rx="17" ry="6.5" className={styles.pillow} />
          <circle cx="64" cy="85" r="9.5" className={styles.head} />
          <path d="M62 82.5q2 1.6 4 0M68 82.5q2 1.6 4 0" className={styles.eyes} />
          <path d="M66.5 89q2 1.4 3.5 0" className={styles.smile} />
          <path d="M74 99c8-14 40-16 104-10v12H74z" className={styles.blanket} />
          <path d="M98 93c10 2 26 2 44 1" className={styles.blanketFold} />
        </g>

        {/* Healing: hearts and plus signs drifting up from the patient */}
        <g className={styles.healing}>
          <path d="M104 74a3 3 0 0 0-4.5 4l4.5 4.3 4.5-4.3a3 3 0 0 0-4.5-4z" className={`${styles.heart} ${styles.float1}`} />
          <path d="M126 76h3v-3h3v3h3v3h-3v3h-3v-3h-3z" className={`${styles.plus} ${styles.float2}`} />
          <path d="M146 74a3 3 0 0 0-4.5 4l4.5 4.3 4.5-4.3a3 3 0 0 0-4.5-4z" className={`${styles.heart} ${styles.float3}`} />
          <path d="M86 78h2.5v-2.5h2.5v2.5h2.5v2.5h-2.5v2.5h-2.5v-2.5h-2.5z" className={`${styles.plus} ${styles.float4}`} />
        </g>
      </svg>
      <span className={styles.label}>{text}</span>
    </div>
  );
}
