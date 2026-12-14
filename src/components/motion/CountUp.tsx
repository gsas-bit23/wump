"use client";
import usePrefersReducedMotion from "@/components/motion/usePrefersReducedMotion";
import { animate, useInView } from "motion/react";
import { useEffect, useRef } from "react";

/** Counts from 0 to `value` when scrolled into view. Server HTML already contains the final value (no layout shift, no-JS safe). */
export default function CountUp({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  duration = 1.4,
  className = "",
  locale = true,
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  className?: string;
  locale?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduced = usePrefersReducedMotion();
  const fmt = (v: number) =>
    `${prefix}${locale ? v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : v.toFixed(decimals)}${suffix}`;

  useEffect(() => {
    if (!inView || reduced || !ref.current) return;
    const el = ref.current;
    const c = animate(0, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => (el.textContent = fmt(v)),
    });
    return () => c.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, reduced, value]);

  return (
    <span ref={ref} className={`num ${className}`}>
      {fmt(value)}
    </span>
  );
}
