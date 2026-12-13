import Link from "next/link";
import SearchBar from "@/components/SearchBar";
import WumpMascot, { TokenLogo } from "@/components/WumpMascot";
import CgBadge from "@/components/CgBadge";
import { supaSelect } from "@/lib/db";
import { fmtPrice } from "@/lib/format";
import type { BacktestSummary } from "@/lib/types";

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
    verdict: "Click to inspect past exit habits & KOL history",
  },
  {
    mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
    symbol: "POPCAT",
    name: "Popcat",
    tag: "Memecoin",
    image: null,
    priceUsd: null,
    verdict: "Click to inspect top holders' past exit habits",
  },
  {
    mint: "AejoXuZM4ATs1bv2wk8iKiBUKNoBnxnnS4bzUDPxpump",
    symbol: "KOL-Shilled",
    name: "Recent KOL call",
    tag: "KOL shilled",
    image: null,
    priceUsd: null,
    verdict: "Click to inspect holder history + KOL past-call pattern",
  },
  {
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    symbol: "WIF",
    name: "dogwifhat",
    tag: "Mid-cap",
    image: null,
    priceUsd: null,
    verdict: "Click to inspect top holder exit habits",
  },
];

async function getHomeData(): Promise<{
  samples: SampleCard[];
  backtest: BacktestSummary | null;
}> {
  const [kvRows, mapRows, btRows] = await Promise.all([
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
    }>("wump_maps?select=mint,symbol,name,image,price_usd,verdict&order=computed_at.desc&limit=20").catch(
      () => [],
    ),
    supaSelect<{ summary: BacktestSummary }>(
      "wump_backtest_summary?select=summary&order=computed_at.desc&limit=1",
      120,
    ).catch(() => []),
  ]);

  const mapByMint = new Map(mapRows.map((m) => [m.mint, m]));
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
        verdict: m?.verdict ?? "Click to view historical exit-habit map",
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

  return { samples, backtest: btRows[0]?.summary ?? null };
}

export default async function HomePage() {
  const { samples, backtest } = await getHomeData();

  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center py-6 sm:py-12">
      {/* Hero */}
      <div className="flex flex-col items-center text-center">
        <WumpMascot size={92} />
        <h1 className="display mt-3 text-5xl tracking-tight text-fg sm:text-6xl">
          <span className="text-lime">wump</span>
        </h1>
        <p className="mt-2 max-w-xl text-lg font-bold text-fg/90 sm:text-xl">
          Past exit habits of today&apos;s top holders.
        </p>
        <p className="mt-1.5 max-w-lg text-sm text-mute">
          Paste any Solana token to see where these wallets took profit on past tokens (their own history) — plus KOL past-call patterns and pump.fun graduation history. Historical — not a prediction.
        </p>
      </div>

      {/* Main Search Box */}
      <div className="mt-7 w-full max-w-2xl">
        <SearchBar />
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-mute">
          <span>Supports raw mints, pump.fun, DexScreener, GMGN &amp; GeckoTerminal links</span>
          <CgBadge />
        </div>
      </div>

      {/* 4 Clickable Real Sample Tokens */}
      <section className="mt-9 w-full">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-widest text-mute">
            Try a live holder-history map
          </h2>
          <span className="text-xs text-mute">Free · no wallet required</span>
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
                    <span className="truncate text-base font-extrabold text-fg group-hover:text-lime">
                      ${s.symbol}
                    </span>
                    <span className="shrink-0 rounded-full border border-line bg-panel2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-mute">
                      {s.tag}
                    </span>
                  </div>
                  {s.priceUsd != null && (
                    <span className="num shrink-0 text-xs font-semibold text-fg/80">
                      {fmtPrice(s.priceUsd)}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-mute group-hover:text-fg/90">
                  {s.verdict}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 3 tiny pills explaining the layers */}
      <div className="mt-8 grid w-full gap-3 sm:grid-cols-3">
        <div className="card-subtle px-4 py-3">
          <div className="text-xs font-extrabold uppercase tracking-wider text-gold">
            1. Past Exit Habits
          </div>
          <p className="mt-1 text-xs text-mute">
            Today&apos;s top 40 holders&apos; entry cost × where these wallets took profit on past tokens.
          </p>
        </div>
        <div className="card-subtle px-4 py-3">
          <div className="text-xs font-extrabold uppercase tracking-wider text-cyan">
            2. KOL Past-Call Pattern
          </div>
          <p className="mt-1 text-xs text-mute">
            Tracked Telegram callers&apos; historical time-to-peak &amp; 24h returns on past calls.
          </p>
        </div>
        <div className="card-subtle px-4 py-3">
          <div className="text-xs font-extrabold uppercase tracking-wider text-lime">
            3. Graduation History
          </div>
          <p className="mt-1 text-xs text-mute">
            Historical share of similar pump.fun graduates (&lt;48h) that stayed above grad price.
          </p>
        </div>
      </div>

      {/* Live Backtest Callout */}
      <Link
        href="/accuracy"
        className="mt-6 flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-navy/70 px-5 py-3.5 text-xs transition hover:border-lime/50"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-lime live-dot" />
          <span className="font-bold text-fg">Published Backtest · So far: no edge vs random</span>
          {backtest ? (
            <span className="text-mute">
              {backtest.sample.whaleWallTokens} tokens tested · habit-cluster sell-vol{" "}
              <strong className="num text-gold">{backtest.whaleWalls.sellVolLift.toFixed(2)}x</strong> vs random · KOL pattern{" "}
              <strong className="num text-cyan">{Math.round(backtest.kolWindows.kolWindowHitRate * 100)}%</strong> vs {Math.round(backtest.kolWindows.globalMedianHitRate * 100)}% · crowd Brier{" "}
              <strong className="num text-fg">{backtest.crowdOdds.brierScore.toFixed(3)}</strong>
            </span>
          ) : (
            <span className="text-mute">
              Real, reproducible backtest numbers vs random baselines — published honestly.
            </span>
          )}
        </div>
        <span className="font-bold text-lime">View /accuracy →</span>
      </Link>
    </div>
  );
}
