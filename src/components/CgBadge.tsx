/**
 * CoinGecko API attribution, shown next to every block of CoinGecko data.
 * Text-only on purpose: the attribution guide (brand.coingecko.com/resources/attribution-guide) allows a text credit with a
 * link, and forbids modified/approximated logos, so we don't draw one.
 */
export default function CgBadge({ className = "" }: { className?: string }) {
  return (
    <a
      href="https://www.coingecko.com/en/api"
      target="_blank"
      rel="noreferrer"
      data-cursor="coingecko"
      className={`inline-flex min-h-6 items-center font-mono text-[11px] font-medium tracking-[0.02em] text-dust transition-colors hover:text-volt ${className}`}
    >
      Data by Coingecko API
    </a>
  );
}
