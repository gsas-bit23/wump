"use client";
import { m, type Variants } from "motion/react";

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};
export const revealItem: Variants = {
  hidden: { opacity: 0, y: 18, clipPath: "inset(0 0 100% 0)" },
  show: { opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)", transition: { duration: 0.75, ease: [0.16, 1, 0.3, 1] } },
};

/** Staggered in-view reveal for a group; children wrapped in <RevealItem>. */
export function Reveal({ children, className = "", as = "div", amount = 0.15 }: { children: React.ReactNode; className?: string; as?: "div" | "section" | "ul"; amount?: number }) {
  const C = as === "section" ? m.section : as === "ul" ? m.ul : m.div;
  return (
    <C className={className} variants={container} initial="hidden" whileInView="show" viewport={{ once: true, amount }}>
      {children}
    </C>
  );
}

export function RevealItem({ children, className = "", id }: { children: React.ReactNode; className?: string; id?: string }) {
  return (
    <m.div id={id} className={className} variants={revealItem}>
      {children}
    </m.div>
  );
}
