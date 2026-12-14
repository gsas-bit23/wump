"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

declare global {
  interface Window {
    __lenis?: { raf: (t: number) => void; scrollTo: (t: number | string | HTMLElement, o?: Record<string, unknown>) => void; destroy: () => void; on: (e: string, cb: () => void) => void };
  }
}

/** Lenis smooth scroll (desktop pointers only; off for touch and prefers-reduced-motion). */
export default function SmoothScroll() {
  const pathname = usePathname();

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;
    if (reduced || !fine) return;
    let raf = 0;
    let destroyed = false;
    import("lenis").then(({ default: Lenis }) => {
      if (destroyed) return;
      const lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 1, anchors: { offset: -80 }, autoRaf: false });
      window.__lenis = lenis as unknown as Window["__lenis"];
      const loop = (t: number) => {
        lenis.raf(t);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      window.dispatchEvent(new Event("lenis:ready"));
    });
    return () => {
      destroyed = true;
      cancelAnimationFrame(raf);
      window.__lenis?.destroy();
      window.__lenis = undefined;
    };
  }, []);

  // new route → top (Lenis keeps its own scroll target)
  useEffect(() => {
    if (window.location.hash) return;
    window.__lenis?.scrollTo(0, { immediate: true, force: true });
  }, [pathname]);

  return null;
}
