"use client";
import { m } from "motion/react";
import { useEffect, useState } from "react";

/** Sticky table of contents with scroll-spy (desktop) / chip row (mobile). */
export default function DocsToc({ items }: { items: [string, string][] }) {
  const [active, setActive] = useState(items[0]?.[0] ?? "");

  useEffect(() => {
    const els = items.map(([h]) => document.getElementById(h.slice(1))).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActive(`#${vis[0].target.id}`);
      },
      { rootMargin: "-20% 0px -65% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [items]);

  return (
    <nav aria-label="On this page" className="lg:sticky lg:top-24">
      <div className="label mb-3 hidden lg:block">On this page</div>
      <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-0">
        {items.map(([h, t], i) => {
          const on = active === h;
          return (
            <li key={h} className="relative">
              <a
                href={h}
                aria-current={on ? "true" : undefined}
                className={`relative flex items-center gap-3 border border-rule px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors lg:border-0 lg:py-2 lg:pl-4 ${
                  on ? "text-bone" : "text-dust hover:text-bone"
                }`}
              >
                <span className="hidden text-molten lg:inline">{String(i + 1).padStart(2, "0")}</span>
                {t}
              </a>
              {on ? <m.span layoutId="toc-bar" className="absolute inset-y-1 left-0 hidden w-[2px] bg-volt lg:block" transition={{ type: "spring", stiffness: 380, damping: 32 }} /> : null}
            </li>
          );
        })}
      </ul>
      <div className="absolute inset-y-0 left-0 hidden w-px bg-rule lg:block" aria-hidden="true" />
    </nav>
  );
}
