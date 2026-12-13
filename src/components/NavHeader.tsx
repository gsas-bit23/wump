import Link from "next/link";
import WumpMascot from "./WumpMascot";

export default function NavHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <WumpMascot size={30} animate={false} />
          <div className="flex items-baseline gap-2">
            <span className="display text-2xl tracking-tight text-lime transition group-hover:text-white">
              wump
            </span>
            <span className="hidden text-xs font-medium text-mute sm:inline">
              know when callers dump
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-0 text-[13px] font-semibold sm:gap-2 sm:text-sm">
          <Link
            href="/"
            className="rounded-full px-2 py-1.5 text-mute sm:px-3 transition hover:bg-panel2 hover:text-fg"
          >
            Check
          </Link>
          <Link
            href="/track"
            className="rounded-full px-2 py-1.5 text-mute sm:px-3 transition hover:bg-panel2 hover:text-fg"
          >
            Track
          </Link>
          <Link
            href="/accuracy"
            className="rounded-full px-2 py-1.5 text-mute sm:px-3 transition hover:bg-panel2 hover:text-fg"
          >
            Accuracy
          </Link>
          <Link
            href="/docs"
            className="rounded-full px-2 py-1.5 text-mute sm:px-3 transition hover:bg-panel2 hover:text-fg"
          >
            Docs
          </Link>
        </nav>
      </div>
    </header>
  );
}
