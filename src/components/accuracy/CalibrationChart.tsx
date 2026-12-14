"use client";
import { m } from "motion/react";

/** Calibration deciles (CONFIRM): predicted vs observed hold rate as paired, scroll-animated columns. */
export default function CalibrationChart({ deciles }: { deciles: { n: number; pred: number; obs: number }[] }) {
  const max = Math.max(0.6, ...deciles.map((d) => Math.max(d.pred, d.obs)));
  return (
    <figure>
      <div className="relative flex h-56 items-end gap-1.5 border-b border-l border-rule pl-1 sm:gap-3" role="img" aria-label="Calibration: predicted vs observed hold rate per decile">
        {[0.25, 0.5].map((g) => (
          <div key={g} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-rule" style={{ bottom: `${(g / max) * 100}%` }}>
            <span className="num absolute -top-2 right-0 bg-ink-2 pl-1 text-[10px] text-dust">{Math.round(g * 100)}%</span>
          </div>
        ))}
        {deciles.map((d, i) => {
          const off = Math.abs(d.obs - d.pred) > 0.12;
          return (
            <div key={i} className="group relative flex h-full flex-1 items-end justify-center gap-[2px]">
              <m.div
                className="w-1/2 origin-bottom bg-bone/30"
                style={{ height: `${(d.pred / max) * 100}%` }}
                initial={{ scaleY: 0 }}
                whileInView={{ scaleY: 1 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.8, delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
              />
              <m.div
                className={`w-1/2 origin-bottom ${off ? "bg-amber" : "bg-volt"}`}
                style={{ height: `${(d.obs / max) * 100}%` }}
                initial={{ scaleY: 0 }}
                whileInView={{ scaleY: 1 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.8, delay: 0.15 + i * 0.05, ease: [0.16, 1, 0.3, 1] }}
              />
              <div className="pointer-events-none absolute -top-12 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap border border-rule bg-ink px-2 py-1 font-mono text-[10px] text-bone group-hover:block">
                said {Math.round(d.pred * 100)}% · held {Math.round(d.obs * 100)}% · n={d.n}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1.5 pl-1 sm:gap-3">
        {deciles.map((d, i) => (
          <div key={i} className="num flex-1 text-center text-[10px] text-dust">
            {Math.round(d.pred * 100)}
          </div>
        ))}
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-4 font-mono text-[10px] uppercase tracking-[0.08em] text-dust">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 bg-bone/30" /> model said
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 bg-volt" /> actually held
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 bg-amber" /> off by &gt; 12 pts
        </span>
        <span>x-axis: predicted % per decile</span>
      </figcaption>
    </figure>
  );
}
