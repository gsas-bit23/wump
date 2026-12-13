import Link from "next/link";
import CgBadge from "./CgBadge";

export default function Footer() {
  return (
    <footer className="border-t border-line/70 bg-navy/60">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 py-5 text-xs text-mute sm:flex-row sm:items-center sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="display text-base text-lime">wump</span>
          <span>Free for everyone · Tested past patterns, not financial advice</span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/track" className="hover:text-fg">
            Track record
          </Link>
          <Link href="/accuracy" className="hover:text-fg">
            Accuracy
          </Link>
          <Link href="/docs" className="hover:text-fg">
            Docs & MCP
          </Link>
          <CgBadge />
        </div>
      </div>
    </footer>
  );
}
