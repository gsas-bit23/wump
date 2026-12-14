"use client";
import { m } from "motion/react";
import { minToFrac } from "@/lib/dial";

/** Kinetic countdown band: the caller's window on a 0 → 24 h log-time strip, with a molten tick at "now". */
export default function WindowStrip({
  startMin,
  endMin,
  elapsedMin,
  active = false,
  delay = 0,
}: {
  startMin: number;
  endMin: number;
  elapsedMin: number | null;
  active?: boolean;
  delay?: number;
}) {
  const a = minToFrac(startMin);
  const b = minToFrac(endMin);
  const now = elapsedMin != null && elapsedMin >= 0 && elapsedMin <= 1440 ? minToFrac(elapsedMin) : null;
  return (
    <div className="relative h-[10px] w-full bg-ink-3" aria-hidden="true">
      <div className="absolute inset-0 bg-[repeating-linear-gradient(90deg,rgba(239,232,218,.14)_0_1px,transparent_1px_10%)]" />
      <m.div
        className={`absolute inset-y-0 origin-left ${active ? "bg-tide" : "bg-tide/60"}`}
        style={{ left: `${a * 100}%`, width: `${Math.max(0.5, (b - a) * 100)}%` }}
        initial={{ scaleX: 0 }}
        whileInView={{ scaleX: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.9, delay, ease: [0.16, 1, 0.3, 1] }}
      />
      {now != null ? (
        <m.div
          className="absolute -inset-y-[3px] w-[2px] bg-molten"
          style={{ left: `calc(${now * 100}% - 1px)` }}
          initial={{ opacity: 0, y: -4 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: delay + 0.6 }}
        />
      ) : null}
    </div>
  );
}
