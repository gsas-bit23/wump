import Link from "next/link";
import SearchBar from "@/components/SearchBar";
import WumpMascot, { TokenLogo } from "@/components/WumpMascot";
import CgBadge from "@/components/CgBadge";
import { supaSelect } from "@/lib/db";
import { fmtPrice } from "@/lib/format";
import R from "@/data/method-results.json";

export const dynamic = "force-dynamic";

interface SampleCard {
  mint: string;
  symbol: string;
  name: string;
  tag: string;
  image: string | null;
  priceUsd: number | null;
  verdict: string | null;
}

const FALLBACK_SAMPLES: SampleCard[] = [
  {
    mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
    symbol: "Fartcoin",
    name: "Fartcoin",
    tag: "Mid-cap",
    image: null,
    priceUsd: null,
    verdict: "Tap to see caller windows",
  },
  {
    mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
    symbol: "POPCAT",
    name: "Popcat",
    tag: "Memecoin",
    image: null,
    priceUsd: null,
    verdict: "Tap to see caller windows",
  },
  {
    mint: "AejoXuZM4ATs1bv2wk8iKiBUKNoBnxnnS4bzUDPxpump",
    symbol: "KOL-Shilled",
    name: "Recent KOL call",
    tag: "KOL shilled",
    image: null,
    priceUsd: null,
    verdict: "Tap to see caller windows",
  },
  {
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    symbol: "WIF",
    name: "dogwifhat",
    tag: "Mid-cap",
    image: null,
    priceUsd: null,
    verdict: "Tap to see caller windows",
  },
];

async function getHomeData(): Promise<{ samples: SampleCard[] }> {
  const [kvRows, mapRows] = await Promise.all([
    supaSelect<{ v: { samples?: { mint: string; tag: string }[] } }>(
      "wump_kv?k=eq.featured_samples&select=v&limit=1",
      60,
    ).catch(() => []),
    supaSelect<{
      mint: string;
      symbol: string | null;
      name: string | null;
      image: string | null;
      price_usd: number | null;
      verdict: string | null;
      sv: string | null;
    }>(
      "wump_maps?select=mint,symbol,name,image,price_usd,verdict,sv:payload->>schemaVersion&order=computed_at.desc&limit=40",
    ).catch(() => []),
  ]);

  // only show verdicts written by the current engine (schema 2: K3 + C2 + descriptive holders)
  const mapByMint = new Map(mapRows.map((m) => [m.mint, m.sv === "2" ? m : { ...m, verdict: null }]));
  const featured = kvRows[0]?.v?.samples;

  let samples: SampleCard[];
  if (featured && featured.length > 0) {
    samples = featured.slice(0, 4).map((f) => {
      const m = mapByMint.get(f.mint);
      return {
        mint: f.mint,
        symbol: m?.symbol || "TOKEN",
        name: m?.name || f.tag,
        tag: f.tag,
        image: m?.image ?? null,
        priceUsd: m?.price_usd ?? null,
        verdict: m?.verdict ?? "Tap to see caller windows",
      };
    });
  } else {
    samples = FALLBACK_SAMPLES.map((f) => {
      const m = mapByMint.get(f.mint);
      return m
        ? {
            ...f,
            symbol: m.symbol || f.symbol,
            name: m.name || f.name,
            image: m.image,
            priceUsd: m.price_usd,
            verdict: m.verdict || f.verdict,
          }
        : f;
    });
  }

  return { samples };
}

export default async function HomePage() {
  const { samples } = await getHomeData();
  const k3 = R.kol.test.find((r) => r.id === "K3")!;
  const c2 = R.crowd.test.find((r) => r.id === "C2")!;

  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center py-6 sm:py-12">
      <div className="flex flex-col items-center text-center">
        <WumpMascot size={88} />
        <h1 className="display mt-3 text-5xl tracking-tight text-fg sm:text-6xl">
          <span className="text-lime">wump</span>
        </h1>
        <p className="mt-2 max-w-xl text-xl font-extrabold text-fg sm:text-2xl">Know when callers dump.</p>
        <p className="mt-1.5 max-w-lg text-sm text-mute">
          Paste a Solana token. See when the KOLs who called it usually peaked, and if a fresh pump.fun graduate tends to hold.
        </p>
      </div>

      <div className="mt-7 w-full max-w-2xl">
        <SearchBar />
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-mute">
          <span>Mint, pump.fun, DexScreener, GMGN or GeckoTerminal link</span>
          <CgBadge />
        </div>
      </div>

      <section className="mt-9 w-full">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-widest text-mute">Try one</h2>
          <span className="text-xs text-mute">Free · no wallet</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {samples.map((s) => (
            <Link
              key={s.mint}
              href={`/t/${s.mint}`}
              className="card group flex items-start gap-3.5 p-4 transition hover:border-lime/60 hover:bg-panel2/80"
            >
              <TokenLogo image={s.image} mint={s.mint} symbol={s.symbol} size={46} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-base font-extrabold text-fg group-hover:text-lime">${s.symbol}</span>
                    <span className="shrink-0 rounded-full border border-line bg-panel2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-mute">
                      {s.tag}
                    </span>
                  </div>
                  {s.priceUsd != null && <span className="num shrink-0 text-xs font-semibold text-fg/80">{fmtPrice(s.priceUsd)}</span>}
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-mute group-hover:text-fg/90">{s.verdict}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <div className="mt-8 grid w-full gap-3 sm:grid-cols-2">
        <Link href="/accuracy#kol" className="card-subtle px-4 py-3 transition hover:border-cyan/50">
          <div className="text-xs font-extrabold uppercase tracking-wider text-cyan">When do callers dump?</div>
          <p className="mt-1 text-xs text-mute">
            Caller windows caught the peak <strong className="num text-fg">{Math.round(k3.hit * 100)}%</strong> vs{" "}
            <strong className="num text-fg">{Math.round(k3.hitPooled * 100)}%</strong> generic, on {k3.nCalls.toLocaleString("en-US")} held-out calls.
          </p>
        </Link>
        <Link href="/accuracy#crowd" className="card-subtle px-4 py-3 transition hover:border-lime/50">
          <div className="text-xs font-extrabold uppercase tracking-wider text-lime">Will it hold?</div>
          <p className="mt-1 text-xs text-mute">
            LOW / MED / HIGH odds at graduation. <strong className="num text-fg">{Math.round(c2.bss * 100)}%</strong> better than the base rate on {c2.n}{" "}
            held-out graduates.
          </p>
        </Link>
      </div>

      <Link
        href="/accuracy"
        className="mt-4 flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-navy/70 px-5 py-3 text-xs transition hover:border-lime/50"
      >
        <span className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-lime live-dot" />
          <span className="font-bold text-fg">Pre-registered, tested twice on held-out data.</span>
          <span className="text-mute">Whale exit levels failed, so they are shown as history only.</span>
        </span>
        <span className="font-bold text-lime">/accuracy →</span>
      </Link>
    </div>
  );
}
