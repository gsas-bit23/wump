"use client";
import { m } from "motion/react";
import CountUp from "@/components/motion/CountUp";

/** Animated comparison bars (transform-only scaleX) for real held-out results. */
export default function ProofBars({
  rows,
}: {
  rows: { label: string; value: number; accent?: boolean; note?: string }[];
}) {
  return (
    <div className="space-y-5">
      {rows.map((r, i) => (
        <div key={r.label}>
          <div className="flex items-baseline justify-between gap-3">
            <span className={`label ${r.accent ? "text-volt" : ""}`}>{r.label}</span>
            <CountUp value={r.value * 100} suffix="%" className={`display text-5xl sm:text-7xl ${r.accent ? "text-volt" : "text-bone/70"}`} />
          </div>
          <div className="relative mt-2 h-3 overflow-hidden bg-ink-3">
            <m.div
              className={`absolute inset-y-0 left-0 w-full origin-left ${r.accent ? "bg-volt" : "bg-bone/40"}`}
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: r.value }}
              viewport={{ once: true, amount: 0.8 }}
              transition={{ duration: 1.3, delay: i * 0.15, ease: [0.16, 1, 0.3, 1] }}
            />
            {/* tick ruler over the bar */}
            <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(90deg,transparent_0_calc(10%-1px),rgba(11,10,9,.9)_calc(10%-1px)_10%)]" />
          </div>
          {r.note ? <div className="mt-1.5 text-xs text-dust">{r.note}</div> : null}
        </div>
      ))}
    </div>
  );
}
