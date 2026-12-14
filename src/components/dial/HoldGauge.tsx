"use client";
import usePrefersReducedMotion from "@/components/motion/usePrefersReducedMotion";
import { m, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { HoldBucket } from "@/lib/types";

const ZONES: { b: HoldBucket; label: string; color: string }[] = [
  { b: "low", label: "LOW", color: "var(--molten)" },
  { b: "medium", label: "MED", color: "var(--amber)" },
  { b: "high", label: "HIGH", color: "var(--volt)" },
];
// needle angle (deg, 0 = pointing up) at each zone centre of the 180° gauge
const ANGLE: Record<HoldBucket, number> = { low: -60, medium: 0, high: 60 };

function arcPath(cx: number, cy: number, r: number, a0: number, a1: number) {
  const p = (a: number) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/**
 * "Will it hold?" gauge: three categorical zones (LOW / MED / HIGH) — the bucket is what Wump shows, never a fake-precise %.
 * `bucket` = real value (token page). `cycle` = landing demo stepping through buckets with each bucket's real CONFIRM hold rate.
 */
export default function HoldGauge({
  bucket,
  cycle = false,
  rates,
  className = "",
  title = "Hold odds gauge",
}: {
  bucket: HoldBucket | null;
  cycle?: boolean;
  rates?: Partial<Record<HoldBucket, string>>;
  className?: string;
  title?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduced = usePrefersReducedMotion();
  const [step, setStep] = useState(0);
  const order: HoldBucket[] = ["low", "medium", "high"];

  useEffect(() => {
    if (!cycle || !inView || reduced) return;
    const t = setInterval(() => setStep((s) => (s + 1) % 3), 2200);
    return () => clearInterval(t);
  }, [cycle, inView, reduced]);

  const shown: HoldBucket | null = cycle ? (reduced ? "high" : order[step]) : bucket;
  const target = shown ? ANGLE[shown] : -90;
  const settled = inView || reduced;

  return (
    <div ref={ref} className={`relative ${className}`}>
      <svg viewBox="0 0 240 150" className="block w-full" role="img" aria-label={`${title}: ${shown ? shown.toUpperCase() : "no data"}`}>
        {/* tick ring */}
        {Array.from({ length: 37 }, (_, i) => {
          const a = -90 + i * 5;
          const r0 = i % 6 === 0 ? 100 : 104;
          const s = Math.sin((a * Math.PI) / 180);
          const c = Math.cos((a * Math.PI) / 180);
          return <line key={i} x1={120 + r0 * s} y1={125 - r0 * c} x2={120 + 110 * s} y2={125 - 110 * c} stroke="var(--bone)" strokeOpacity={i % 6 === 0 ? 0.7 : 0.25} strokeWidth="1" />;
        })}
        {ZONES.map((z, i) => {
          const a0 = -90 + i * 60 + 1.5;
          const a1 = -90 + (i + 1) * 60 - 1.5;
          const on = shown === z.b;
          return (
            <g key={z.b}>
              <path d={arcPath(120, 125, 86, a0, a1)} fill="none" stroke={z.color} strokeOpacity={on ? 1 : 0.22} strokeWidth={on ? 16 : 12} style={{ transition: "all .5s cubic-bezier(.16,1,.3,1)" }} />
              <text
                x={120 + 64 * Math.sin(((a0 + a1) / 2) * (Math.PI / 180))}
                y={125 - 64 * Math.cos(((a0 + a1) / 2) * (Math.PI / 180)) + 4}
                textAnchor="middle"
                fontFamily="var(--font-jbmono)"
                fontSize="11"
                fontWeight="700"
                letterSpacing="1.5"
                fill={on ? z.color : "var(--dust)"}
              >
                {z.label}
              </text>
            </g>
          );
        })}
        <m.g
          initial={false}
          animate={{ rotate: settled ? target : -90 }}
          transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 90, damping: 9, mass: 0.9 }}
          style={{ originX: 0.5, originY: 1 }}
        >
          <line x1="120" y1="125" x2="120" y2="78" stroke="var(--bone)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="120" cy="78" r="4" fill="var(--molten)" />
        </m.g>
        <circle cx="120" cy="125" r="8" fill="var(--ink)" stroke="var(--bone)" strokeWidth="2" />
      </svg>
      {rates ? (
        <div className="mt-2 grid grid-cols-3 text-center">
          {ZONES.map((z) => (
            <div key={z.b}>
              <div className="num text-lg font-bold transition-colors duration-500 sm:text-xl" style={{ color: shown === z.b ? z.color : "var(--dust)" }}>
                {rates[z.b] ?? "–"}
              </div>
              <div className="label text-[10px]">{z.label} held</div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
