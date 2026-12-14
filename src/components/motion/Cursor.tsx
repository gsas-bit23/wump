"use client";
import { useEffect, useRef } from "react";

/**
 * Instrument-style cursor: a crosshair dot + a lagging reticle ring that locks onto interactive elements
 * (it grows and shows a tiny label from data-cursor). Fine pointers only; disabled for reduced motion.
 */
export default function Cursor() {
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduced || !dot.current || !ring.current) return;
    const root = document.documentElement;
    root.classList.add("has-cursor");
    let x = -100, y = -100, rx = -100, ry = -100, s = 1, ts = 1, raf = 0, shown = false;

    const move = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      if (!shown) {
        shown = true;
        rx = x;
        ry = y;
        dot.current!.style.opacity = "1";
        ring.current!.style.opacity = "1";
      }
      const t = (e.target as Element | null)?.closest?.("a,button,input,[data-cursor],label,summary,select");
      const isText = t?.tagName === "INPUT";
      ts = t ? (isText ? 0.6 : 2.1) : 1;
      const lab = t?.getAttribute("data-cursor") ?? "";
      if (label.current && label.current.textContent !== lab) label.current.textContent = lab;
      ring.current!.dataset.active = t ? "1" : "0";
    };
    const leave = () => {
      shown = false;
      dot.current!.style.opacity = "0";
      ring.current!.style.opacity = "0";
    };
    const down = () => (ts *= 0.8);
    const tick = () => {
      rx += (x - rx) * 0.18;
      ry += (y - ry) * 0.18;
      s += (ts - s) * 0.18;
      dot.current!.style.transform = `translate3d(${x}px,${y}px,0)`;
      ring.current!.style.transform = `translate3d(${rx}px,${ry}px,0) scale(${s.toFixed(3)})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", down, { passive: true });
    document.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      root.classList.remove("has-cursor");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", down);
      document.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <>
      <div
        ref={ring}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[70] -ml-4 -mt-4 h-8 w-8 rounded-full border border-bone/70 opacity-0 mix-blend-difference transition-[border-color,opacity] duration-200 data-[active=1]:border-volt"
      >
        <span className="absolute left-1/2 top-[-3px] h-[5px] w-px -translate-x-1/2 bg-bone/70" />
        <span className="absolute bottom-[-3px] left-1/2 h-[5px] w-px -translate-x-1/2 bg-bone/70" />
        <span className="absolute left-[-3px] top-1/2 h-px w-[5px] -translate-y-1/2 bg-bone/70" />
        <span className="absolute right-[-3px] top-1/2 h-px w-[5px] -translate-y-1/2 bg-bone/70" />
        <span ref={label} className="label absolute left-full top-full ml-1 mt-1 whitespace-nowrap text-[7px] text-volt" />
      </div>
      <div
        ref={dot}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[71] -ml-[3px] -mt-[3px] h-[6px] w-[6px] rounded-full bg-molten opacity-0"
      />
    </>
  );
}
