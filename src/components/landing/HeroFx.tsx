"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const FieldShader = dynamic(() => import("./FieldShader"), { ssr: false });

/** Loads the WebGL field only after the page is idle, and never for reduced motion. */
export default function HeroFx() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    let id = 0;
    let to: ReturnType<typeof setTimeout> | undefined;
    if (w.requestIdleCallback) id = w.requestIdleCallback(() => setOn(true), { timeout: 2500 });
    else to = setTimeout(() => setOn(true), 1200);
    return () => {
      if (id && w.cancelIdleCallback) w.cancelIdleCallback(id);
      if (to) clearTimeout(to);
    };
  }, []);
  return on ? <FieldShader className="absolute inset-0 h-full w-full" /> : null;
}
