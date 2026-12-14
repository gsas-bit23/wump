"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { m } from "motion/react";
import DialMark from "./DialMark";

const LINKS = [
  { href: "/", label: "Check", n: "01" },
  { href: "/track", label: "Track", n: "02" },
  { href: "/accuracy", label: "Accuracy", n: "03" },
  { href: "/docs", label: "Docs", n: "04" },
];

export default function NavHeader() {
  const path = usePathname() || "/";
  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/t/") : path.startsWith(href));

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-ink/90 backdrop-blur-[6px]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-1 sm:px-6">
        <Link href="/" className="group flex min-h-11 items-center gap-2" data-cursor="home">
          <DialMark size={28} />
          <span className="display text-[26px] leading-none text-bone transition-colors group-hover:text-volt">wump</span>
          <span className="label hidden pl-2 lg:inline">caller dump dial</span>
        </Link>

        <nav aria-label="Main" className="flex items-center">
          {LINKS.map((l) => {
            const on = active(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={on ? "page" : undefined}
                className={`relative inline-flex min-h-11 items-center px-2 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] transition-colors max-[359px]:px-1.5 max-[359px]:tracking-[0.03em] sm:px-3 sm:text-xs ${
                  on ? "text-bone" : "text-dust hover:text-bone"
                }`}
              >
                <span className="mr-1 hidden text-molten sm:inline">{l.n}</span>
                {l.label}
                {on ? (
                  <m.span
                    layoutId="nav-underline"
                    className="absolute inset-x-2 -bottom-[5px] h-[2px] bg-volt sm:inset-x-3"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                ) : null}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
