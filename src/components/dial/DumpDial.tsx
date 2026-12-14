"use client";
import { useEffect, useRef, type RefObject } from "react";
import { fracToRad, fmtDialTime, minToFrac, minToRad, DIAL_MAJOR_TICKS, DIAL_MINOR_TICKS, type DialDot } from "@/lib/dial";

export interface DialState {
  /** hand position in minutes after the call (0..1440) */
  hand: number;
  /** 0..1 reveal progress of the dot cloud */
  dots: number;
  /** 0..1 draw progress of the window arc */
  win: number;
  /** 0..1 call ping phase (0 = none) */
  ping: number;
  /** 0..1 hand visibility */
  handOn: number;
}

export const DIAL_FINAL: DialState = { hand: 0, dots: 1, win: 1, ping: 0, handOn: 1 };

const C = {
  bone: "239,232,218",
  dust: "165,157,144",
  molten: "255,90,31",
  tide: "111,231,224",
  ink: "#0b0a09",
};

type Mode = "loop" | "external" | "token";

function prefersReduced() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/**
 * The "Dump Dial": a 270° log-time instrument from the call (0) to 24 h after it.
 * - mode "loop": decorative-but-real hero loop (hand sweeps through the real pooled window)
 * - mode "external": state driven by a parent (GSAP ScrollTrigger story)
 * - mode "token": real caller window + hand at the real time since the call
 * Renders on <canvas>, only while on screen; static frame under prefers-reduced-motion.
 */
export default function DumpDial({
  mode,
  dots,
  window: win,
  stateRef,
  elapsedMin,
  ariaLabel,
  className = "",
  callLabel = "CALL",
  statusText,
  hand: showHand = true,
}: {
  mode: Mode;
  dots?: DialDot[];
  window: { startMin: number; endMin: number } | null;
  stateRef?: RefObject<DialState>;
  elapsedMin?: number;
  ariaLabel: string;
  className?: string;
  callLabel?: string;
  /** token mode: override for the status line under the readout */
  statusText?: { inside: string; before: string; after: string };
  /** token mode: false = no hand/readout (e.g. no caller, reference window only) */
  hand?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = prefersReduced();
    const css = getComputedStyle(document.documentElement);
    const mono = css.getPropertyValue("--font-jbmono").trim() || "ui-monospace, monospace";
    const disp = css.getPropertyValue("--font-shoulders").trim() || "system-ui, sans-serif";

    let w = 0;
    let dpr = 1;
    const local: DialState = { hand: 0, dots: dots?.length ? 1 : 0, win: 1, ping: 0, handOn: showHand ? 1 : 0 };
    const t0 = performance.now();
    let visible = false;
    let raf = 0;
    let last = "";

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      w = Math.max(120, Math.floor(rect.width));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(w * 0.9 * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${w * 0.9}px`;
      last = "";
    };

    const getState = (now: number): DialState => {
      if (mode === "external" && stateRef?.current) return stateRef.current;
      if (mode === "token") {
        const target = elapsedMin ?? 0;
        if (reduced) return { ...local, hand: target, ping: 0 };
        const t = clamp01((now - t0) / 1800);
        const tf = minToFrac(Math.min(1440, target));
        const f = tf * easeOutExpo(t);
        // convert dial fraction back to minutes for drawing
        const hand = Math.expm1(f * Math.log1p(1440));
        const ping = ((now - t0) / 2400) % 1;
        return { ...local, hand, ping, win: easeOutExpo(clamp01((now - t0 - 300) / 1400)) };
      }
      // loop: 9 s cycle — ping, sweep through 24 h, rest
      if (reduced) {
        const mid = win ? Math.expm1((Math.log1p(win.startMin) + Math.log1p(win.endMin)) / 2) : 60;
        return { ...local, hand: mid, ping: 0 };
      }
      const cyc = ((now - t0) / 1000) % 9;
      const ping = cyc < 1.2 ? cyc / 1.2 : 0;
      const sweep = clamp01((cyc - 0.5) / 7);
      const hand = Math.expm1(easeInOut(sweep) * Math.log1p(1440));
      const handOn = cyc > 8.4 ? 1 - (cyc - 8.4) / 0.6 : 1;
      return { ...local, hand, ping, handOn };
    };

    const draw = (s: DialState) => {
      const key = `${w}|${s.hand.toFixed(2)}|${s.dots.toFixed(4)}|${s.win.toFixed(4)}|${s.ping.toFixed(3)}|${s.handOn.toFixed(3)}`;
      if (key === last) return;
      last = key;
      const h = w * 0.9;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = w * 0.47;
      const R = w * 0.36;
      const fs = Math.max(10, Math.round(w * 0.03));

      // window sector wash
      const inWin = (m: number) => !!win && m >= win.startMin && m <= win.endMin;
      if (win && s.win > 0) {
        const a0 = minToRad(win.startMin);
        const a1 = a0 + (minToRad(win.endMin) - a0) * s.win;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.9, a0, a1);
        ctx.arc(cx, cy, R * 0.42, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = `rgba(${C.tide},0.07)`;
        ctx.fill();
      }

      // rings
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(${C.bone},0.32)`;
      ctx.beginPath();
      ctx.arc(cx, cy, R, fracToRad(0), fracToRad(1));
      ctx.stroke();
      ctx.strokeStyle = `rgba(${C.bone},0.12)`;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.42, fracToRad(0), fracToRad(1));
      ctx.stroke();

      // micro ticks
      ctx.strokeStyle = `rgba(${C.bone},0.16)`;
      ctx.beginPath();
      for (let i = 0; i <= 96; i++) {
        const a = fracToRad(i / 96);
        ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        ctx.lineTo(cx + Math.cos(a) * R * 1.02, cy + Math.sin(a) * R * 1.02);
      }
      ctx.stroke();
      ctx.strokeStyle = `rgba(${C.bone},0.4)`;
      ctx.beginPath();
      for (const m of DIAL_MINOR_TICKS) {
        const a = minToRad(m);
        ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        ctx.lineTo(cx + Math.cos(a) * R * 1.04, cy + Math.sin(a) * R * 1.04);
      }
      ctx.stroke();

      // major ticks + labels
      ctx.font = `500 ${fs}px ${mono}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const t of DIAL_MAJOR_TICKS) {
        const a = minToRad(t.min);
        ctx.strokeStyle = `rgba(${C.bone},0.85)`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * R * 0.97, cy + Math.sin(a) * R * 0.97);
        ctx.lineTo(cx + Math.cos(a) * R * 1.08, cy + Math.sin(a) * R * 1.08);
        ctx.stroke();
        ctx.fillStyle = `rgba(${C.bone},0.75)`;
        ctx.fillText(t.label, cx + Math.cos(a) * R * 1.19, cy + Math.sin(a) * R * 1.19);
      }
      // call marker label
      {
        const a = minToRad(0);
        ctx.fillStyle = `rgb(${C.molten})`;
        ctx.font = `700 ${Math.max(9, fs - 2)}px ${mono}`;
        ctx.fillText(callLabel, cx + Math.cos(a) * R * 1.2, cy + Math.sin(a) * R * 1.2 + fs * 1.15);
      }
      ctx.lineWidth = 1;

      // dot cloud (real peaks)
      if (dots && dots.length && s.dots > 0) {
        const N = dots.length;
        const head = s.dots * N;
        const span = Math.max(8, N * 0.05);
        const dr = Math.max(1.1, w * 0.0042);
        const r0 = R * 0.46;
        const r1 = R * 0.88;
        const settledIn = new Path2D();
        const settledOut = new Path2D();
        for (let i = 0; i < N; i++) {
          if (i > head) break;
          const d = dots[i];
          const t = clamp01((head - i) / span);
          const a = fracToRad(d.f);
          const rr = r0 + (r1 - r0) * d.r + (1 - easeOutExpo(t)) * R * 0.3;
          const x = cx + Math.cos(a) * rr;
          const y = cy + Math.sin(a) * rr;
          const inside = s.win > 0.98 && inWin(Math.expm1(d.f * Math.log1p(1440)));
          if (t >= 1) {
            const p = inside ? settledIn : settledOut;
            p.moveTo(x + dr, y);
            p.arc(x, y, dr, 0, Math.PI * 2);
          } else {
            ctx.fillStyle = `rgba(${C.bone},${(0.6 * t).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(x, y, dr, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.fillStyle = `rgba(${C.bone},0.5)`;
        ctx.fill(settledOut);
        ctx.fillStyle = `rgba(${C.tide},0.95)`;
        ctx.fill(settledIn);
      }

      // window arc
      if (win && s.win > 0) {
        const a0 = minToRad(win.startMin);
        const a1 = a0 + (minToRad(win.endMin) - a0) * s.win;
        ctx.lineCap = "butt";
        ctx.strokeStyle = `rgba(${C.tide},0.22)`;
        ctx.lineWidth = R * 0.11;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.935, a0, a1);
        ctx.stroke();
        ctx.strokeStyle = `rgb(${C.tide})`;
        ctx.lineWidth = R * 0.045;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.935, a0, a1);
        ctx.stroke();
        ctx.lineWidth = 1;
        if (s.win > 0.98) {
          ctx.font = `600 ${Math.max(9, fs - 1)}px ${mono}`;
          ctx.fillStyle = `rgb(${C.tide})`;
          for (const [m, off] of [
            [win.startMin, -1],
            [win.endMin, 1],
          ] as const) {
            const a = minToRad(m) + off * 0.1;
            const tx = cx + Math.cos(a) * R * 0.74;
            const ty = cy + Math.sin(a) * R * 0.74;
            const txt = fmtDialTime(m);
            const tw = ctx.measureText(txt).width;
            ctx.fillStyle = "rgba(11,10,9,0.85)";
            ctx.fillRect(tx - tw / 2 - 4, ty - fs * 0.7, tw + 8, fs * 1.4);
            ctx.fillStyle = `rgb(${C.tide})`;
            ctx.fillText(txt, tx, ty);
          }
        }
      }

      // call ping
      if (s.ping > 0 && s.ping < 1) {
        const a = minToRad(0);
        const px = cx + Math.cos(a) * R;
        const py = cy + Math.sin(a) * R;
        for (const k of [0, 0.35]) {
          const p = clamp01(s.ping - k) / (1 - k);
          if (p <= 0) continue;
          ctx.strokeStyle = `rgba(${C.molten},${(1 - p).toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(px, py, 4 + p * R * 0.28, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.lineWidth = 1;
      }
      {
        const a = minToRad(0);
        ctx.fillStyle = `rgb(${C.molten})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, Math.max(3, w * 0.009), 0, Math.PI * 2);
        ctx.fill();
      }

      // hand + sweep trail
      if (s.handOn > 0) {
        const ah = minToRad(s.hand);
        const alpha = s.handOn;
        const trail = 0.55;
        const a0 = Math.max(fracToRad(0), ah - trail);
        if (ah > a0 + 0.001 && typeof ctx.createConicGradient === "function") {
          const g = ctx.createConicGradient(a0, cx, cy);
          const span = (ah - a0) / (Math.PI * 2);
          g.addColorStop(0, `rgba(${C.molten},0)`);
          g.addColorStop(Math.min(1, span), `rgba(${C.molten},${(0.3 * alpha).toFixed(3)})`);
          g.addColorStop(Math.min(1, span + 0.0001), `rgba(${C.molten},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, R * 0.98, a0, ah);
          ctx.closePath();
          ctx.fill();
        }
        ctx.strokeStyle = `rgba(${C.molten},${alpha})`;
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ah) * R * 0.06, cy + Math.sin(ah) * R * 0.06);
        ctx.lineTo(cx + Math.cos(ah) * R * 1.05, cy + Math.sin(ah) * R * 1.05);
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.fillStyle = C.ink;
        ctx.strokeStyle = `rgba(${C.molten},${alpha})`;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(4, R * 0.05), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // readout in the open bottom of the dial
        const inside = inWin(s.hand);
        ctx.globalAlpha = alpha;
        ctx.font = `700 ${Math.round(w * 0.085)}px ${disp}`;
        ctx.fillStyle = `rgb(${C.bone})`;
        ctx.fillText(s.hand >= 1440 && mode === "token" ? "24h+" : fmtDialTime(s.hand), cx, cy + R * 0.5);
        if (win) {
          const st = statusText ?? { inside: "INSIDE WINDOW", before: "BEFORE WINDOW", after: "AFTER WINDOW" };
          ctx.font = `700 ${Math.max(9, fs - 1)}px ${mono}`;
          ctx.fillStyle = inside ? `rgb(${C.tide})` : `rgba(${C.dust},1)`;
          ctx.fillText(inside ? st.inside : s.hand < win.startMin ? st.before : st.after, cx, cy + R * 0.5 + w * 0.06);
        }
        ctx.globalAlpha = 1;
      }
    };

    const frame = (now: number) => {
      raf = 0;
      if (!visible) return;
      draw(getState(now));
      if (!reduced || mode === "external") raf = requestAnimationFrame(frame);
    };

    resize();
    const ro = new ResizeObserver(() => {
      resize();
      draw(getState(performance.now()));
    });
    ro.observe(wrap);
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
        if (visible && !raf) raf = requestAnimationFrame(frame);
      },
      { rootMargin: "120px" },
    );
    io.observe(wrap);
    draw(getState(performance.now()));

    return () => {
      ro.disconnect();
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [mode, dots, win, stateRef, elapsedMin, callLabel, statusText, showHand]);

  return (
    <div ref={wrapRef} className={`relative w-full ${className}`} style={{ aspectRatio: "1 / 0.9" }}>
      <canvas ref={canvasRef} role="img" aria-label={ariaLabel} className="block h-full w-full" />
    </div>
  );
}
