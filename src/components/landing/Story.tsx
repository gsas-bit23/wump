"use client";
import { useEffect, useMemo, useRef } from "react";
import usePrefersReducedMotion from "@/components/motion/usePrefersReducedMotion";
import DumpDial, { DIAL_FINAL, type DialState } from "@/components/dial/DumpDial";
import { dotsFromBins, fmtDialTime, fracToMin } from "@/lib/dial";
import type { LandingDial } from "@/lib/landing";

interface Chapter {
  k: string;
  title: React.ReactNode;
  sub: React.ReactNode;
}

/**
 * Scroll-played story: one sticky Dump Dial, four chapters. GSAP ScrollTrigger scrubs the dial state
 * (call ping → real peak dots rain in → the real 50% window draws → the hand sweeps the clock).
 * Reduced motion: no scrub, final dial + all chapters as a plain list.
 */
export default function Story({ dial }: { dial: LandingDial }) {
  const root = useRef<HTMLElement>(null);
  const state = useRef<DialState>({ hand: 0, dots: 0, win: 0, ping: 0, handOn: 0 });
  const reduced = usePrefersReducedMotion();
  const perDot = Math.max(1, Math.round(dial.nCalls / 640));
  const dots = useMemo(() => dotsFromBins(dial.bins, perDot, 11), [dial.bins, perDot]);
  const w = dial.window;
  const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v * 100)}%`);

  const chapters: Chapter[] = [
    {
      k: "01 / the call",
      title: (
        <>
          A caller posts <span className="serif text-molten">a token.</span>
        </>
      ),
      sub: "The clock starts at zero.",
    },
    {
      k: "02 / the peaks",
      title: (
        <>
          Then it peaks. <span className="serif text-bone/70">But when?</span>
        </>
      ),
      sub: (
        <>
          Each dot ≈ <b className="num text-bone">{perDot}</b> of <b className="num text-bone">{dial.nCalls.toLocaleString("en-US")}</b> real calls, placed at the
          minute its 24 h peak hit. {dial.firstMinuteShare != null ? <>{pct(dial.firstMinuteShare)} peaked in the very first minute.</> : null}
        </>
      ),
    },
    {
      k: "03 / the window",
      title: (
        <>
          Half of them land <span className="serif text-tide">here.</span>
        </>
      ),
      sub: w ? (
        <>
          <b className="num text-tide">{pct(dial.windowShare)}</b> of peaks fell between <b className="num text-bone">{fmtDialTime(w.startMin)}</b> and{" "}
          <b className="num text-bone">{fmtDialTime(w.endMin)}</b>. Wump slides this band for every caller, using their own past calls.
        </>
      ) : (
        "Wump slides this band for every caller, using their own past calls."
      ),
    },
    {
      k: "04 / the watch",
      title: (
        <>
          Then it <span className="serif text-volt">watches</span> the clock.
        </>
      ),
      sub: "Open any token: the hand shows how long ago each caller posted, and whether you are inside their window right now.",
    },
  ];

  useEffect(() => {
    if (reduced) {
      state.current = { ...DIAL_FINAL, hand: w ? fracToMin(0.62) : 120 };
      return;
    }
    let killed = false;
    let cleanup = () => {};
    (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (killed || !root.current) return;
      gsap.registerPlugin(ScrollTrigger);
      const el = root.current;
      const caps = Array.from(el.querySelectorAll<HTMLElement>("[data-ch]"));
      const bars = Array.from(el.querySelectorAll<HTMLElement>("[data-bar]"));
      const s = state.current;
      const proxy = { f: 0 };
      const setCh = (i: number) =>
        caps.forEach((c, j) => {
          c.dataset.on = j === i ? "1" : "0";
          if (bars[j]) bars[j].dataset.on = j <= i ? "1" : "0";
        });
      setCh(0);

      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: {
          trigger: el,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.6,
          onUpdate: (st) => {
            const p = st.progress;
            setCh(p < 0.14 ? 0 : p < 0.5 ? 1 : p < 0.7 ? 2 : 3);
          },
        },
      });
      tl.to(s, { ping: 1, duration: 0.12 }, 0)
        .to(s, { dots: 1, duration: 0.36, ease: "power1.inOut" }, 0.14)
        .to(s, { win: 1, duration: 0.16, ease: "power2.out" }, 0.52)
        .to(s, { handOn: 1, duration: 0.04 }, 0.7)
        .to(proxy, { f: 1, duration: 0.28, ease: "power1.inOut", onUpdate: () => void (s.hand = fracToMin(proxy.f)) }, 0.71)
        .to({}, { duration: 0.02 });

      const lenis = window.__lenis;
      lenis?.on("scroll", ScrollTrigger.update);
      const onReady = () => window.__lenis?.on("scroll", ScrollTrigger.update);
      window.addEventListener("lenis:ready", onReady);
      cleanup = () => {
        window.removeEventListener("lenis:ready", onReady);
        tl.scrollTrigger?.kill();
        tl.kill();
      };
    })();
    return () => {
      killed = true;
      cleanup();
    };
  }, [w, reduced]);

  if (reduced) {
    return (
      <section aria-label="How the dial works" className="mx-auto grid max-w-7xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2">
        <DumpDial mode="external" stateRef={state} dots={dots} window={w} ariaLabel="Dump Dial: real peak times of resolved KOL calls with the 50% window" />
        <ol className="space-y-8">
          {chapters.map((c) => (
            <li key={c.k}>
              <div className="label text-molten">{c.k}</div>
              <h2 className="display mt-2 text-4xl sm:text-5xl">{c.title}</h2>
              <p className="mt-2 max-w-md text-dust">{c.sub}</p>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    <section ref={root} aria-label="How the dial works" className="relative h-[420vh]">
      <div className="sticky top-[53px] flex h-[calc(100svh-53px)] flex-col overflow-hidden lg:grid lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
        <div className="relative mx-auto w-full max-w-[min(92vw,58svh)] flex-none pt-3 lg:max-w-[min(46vw,82svh)] lg:pt-0">
          <DumpDial mode="external" stateRef={state} dots={dots} window={w} ariaLabel="Dump Dial: real peak times of resolved KOL calls with the 50% window" />
        </div>
        <div className="relative flex-1 px-5 sm:px-8 lg:pr-16">
          {/* progress rail */}
          <div className="mb-5 flex gap-1.5" aria-hidden="true">
            {chapters.map((c, i) => (
              <span key={c.k} data-bar="" data-on={i === 0 ? "1" : "0"} className="h-[3px] flex-1 origin-left scale-x-[0.12] bg-bone/25 transition-transform duration-700 data-[on=1]:scale-x-100 data-[on=1]:bg-molten" />
            ))}
          </div>
          <div className="relative min-h-[210px] sm:min-h-[240px]">
            {chapters.map((c, i) => (
              <div
                key={c.k}
                data-ch=""
                data-on={i === 0 ? "1" : "0"}
                className="pointer-events-none absolute inset-0 translate-y-6 opacity-0 transition-[opacity,transform] duration-700 ease-[cubic-bezier(.16,1,.3,1)] data-[on=1]:pointer-events-auto data-[on=1]:translate-y-0 data-[on=1]:opacity-100"
              >
                <div className="label text-molten">{c.k}</div>
                <h2 className="display mt-3 text-[clamp(2.4rem,6.2vw,5.2rem)]">{c.title}</h2>
                <p className="mt-3 max-w-md text-[15px] leading-relaxed text-dust sm:text-base">{c.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
