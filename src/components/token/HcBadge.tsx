import Link from "next/link";

export default function HcBadge({ text, href = "/track" }: { text: string; href?: string }) {
  return (
    <Link
      href={href}
      data-cursor="★ rule"
      title="Pre-registered high-confidence rule, passed held-out TEST + CONFIRM. Live results on /track."
      className="star-shimmer inline-flex items-center gap-1.5 border border-amber/60 px-2 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-amber transition-colors hover:border-amber"
    >
      <span aria-hidden="true">★</span> {text}
    </Link>
  );
}
