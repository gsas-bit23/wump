import Link from "next/link";
import CgBadge from "./CgBadge";
import DialMark from "./DialMark";

export default function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-rule">
      <div className="mx-auto max-w-7xl px-4 pb-8 pt-10 sm:px-6">
        <div className="flex flex-col justify-between gap-8 sm:flex-row sm:items-end">
          <div>
            <div className="flex items-center gap-3">
              <DialMark size={34} spin={false} />
              <span className="display text-5xl text-bone sm:text-6xl">wump</span>
            </div>
            <p className="mt-3 max-w-sm text-sm text-dust">
              Free for everyone. Tested past patterns, <span className="serif text-bone">not</span> financial advice.
            </p>
          </div>
          <div className="flex flex-col items-start gap-3 sm:items-end">
            <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-0 font-mono text-xs uppercase tracking-[0.1em] text-dust">
              <Link href="/track" className="link-u inline-flex min-h-11 items-center hover:text-bone">
                Track record
              </Link>
              <Link href="/accuracy" className="link-u inline-flex min-h-11 items-center hover:text-bone">
                Accuracy
              </Link>
              <Link href="/docs" className="link-u inline-flex min-h-11 items-center hover:text-bone">
                Docs &amp; MCP
              </Link>
            </nav>
            <CgBadge />
          </div>
        </div>
        <div className="ticks mt-8 opacity-60" />
      </div>
    </footer>
  );
}
