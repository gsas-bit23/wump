"use client";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import dynamic from "next/dynamic";
import SmoothScroll from "./SmoothScroll";

// Cursor is pointer-only chrome: never part of the server HTML, loaded after hydration.
const Cursor = dynamic(() => import("./Cursor"), { ssr: false });

/** Global motion layer: lean motion features, user-respecting reduced motion, Lenis smooth scroll, custom cursor. */
export default function MotionShell({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <SmoothScroll />
        <Cursor />
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
