"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import SearchBar from "./SearchBar";
import SellMapChart from "./SellMapChart";
import WumpMascot, { TokenLogo } from "./WumpMascot";
import CgBadge from "./CgBadge";
import {
  ago,
  fmtDurMin,
  fmtMult,
  fmtPct,
  fmtPrice,
  fmtSupplyPct,
  fmtUsd,
  shortAddr,
} from "@/lib/format";
import type { SellMap } from "@/lib/types";

const LOADING_STEPS = [
  "Fetching token pools & top 40 holders from CoinGecko...",
  "Filtering CEX, LP & Solana program vaults via Helius...",
  "Profiling each holder's past exit multiples...",
  "Grouping historical exit clusters, KOL past calls & grad history...",
];

export default function TokenMapView({
  mint,
  initialMap,
}: {
  mint: string;
  initialMap: SellMap | null;
}) {
  const [map, setMap] = useState<SellMap | null>(initialMap);
  const [loading, setLoading] = useState(!initialMap);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [showAllWhales, setShowAllWhales] = useState(false);
  const [showAllKols, setShowAllKols] = useState(false);
  const [copied, setCopied] = useState(false);

  const refreshMap = useCallback(async () => {
    setError(null);
    setRefreshing(true);
    try {
      const res = await fetch(`/api/map/${encodeURIComponent(mint)}?refresh=1`);
      const data = (await res.json()) as { ok?: boolean; map?: SellMap; error?: string; code?: string };
      if (!res.ok || !data.ok || !data.map) {
        setError({ message: data.error || "Failed to load sell map.", code: data.code });
      } else {
        setMap(data.map);
      }
    } catch {
      setError({ message: "Network error while computing sell map.", code: "NETWORK" });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mint]);

  useEffect(() => {
    if (initialMap) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/map/${encodeURIComponent(mint)}`);
        const data = (await res.json()) as { ok?: boolean; map?: SellMap; error?: string; code?: string };
        if (cancelled) return;
        if (!res.ok || !data.ok || !data.map) {
          setError({ message: data.error || "Failed to load sell map.", code: data.code });
        } else {
          setMap(data.map);
        }
      } catch {
        if (!cancelled) {
          setError({ message: "Network error while computing sell map.", code: "NETWORK" });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialMap, mint]);

  useEffect(() => {
    if (!loading) return;
    const t = setInterval(() => {
      setStepIdx((i) => (i + 1) % LOADING_STEPS.length);
    }, 1500);
    return () => clearInterval(t);
  }, [loading]);

  function copyLink() {
    if (typeof window === "undefined") return;
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (loading && !map) {
    return (
      <div className="space-y-6">
        <SearchBar initialValue={mint} compact />
        <div className="card flex flex-col items-center justify-center px-6 py-14 text-center">
          <WumpMascot size={82} />
          <h1 className="display mt-4 text-2xl text-fg">Scanning top holders&apos; past exit habits...</h1>
          <p className="mt-2 max-w-md text-sm text-mute">{LOADING_STEPS[stepIdx]}</p>
          <div className="mt-5 h-2 w-64 overflow-hidden rounded-full bg-panel2">
            <div
              className="h-full rounded-full bg-lime transition-all duration-700"
              style={{ width: `${((stepIdx + 1) / LOADING_STEPS.length) * 92}%` }}
            />
          </div>
          <p className="num mt-3 text-xs text-mute/80">{shortAddr(mint, 6)}</p>
        </div>
      </div>
    );
  }

  if (error && !map) {
    return (
      <div className="space-y-6">
        <SearchBar initialValue={mint} compact />
        <div className="card mx-auto max-w-xl p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-pink/15 text-xl text-pink">
            !
          </div>
          <h1 className="display text-2xl text-fg">
            {error.code === "RATE_LIMITED"
              ? "Slow down, speedster"
              : error.code === "INVALID_MINT"
                ? "That doesn't look like a Solana mint"
                : "Couldn't map this token"}
          </h1>
          <p className="mt-2 text-sm text-mute">{error.message}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => refreshMap()}
              className="cursor-pointer rounded-xl bg-lime px-4 py-2 text-sm font-bold text-bg hover:brightness-110"
            >
              Try again
            </button>
            <Link
              href="/"
              className="rounded-xl border border-line bg-panel2 px-4 py-2 text-sm font-semibold text-fg hover:border-lime/50"
            >
              Back to samples
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!map) return null;

  const { token, whales, kols, crowd } = map;
  const shareUrl =
    typeof window !== "undefined" ? window.location.href : `https://wump.vercel.app/t/${mint}`;
  const tweetText = `$${token.symbol} holder exit history on wump:\n${map.verdict}\n\nData by @coingecko API`;
  const xIntentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(shareUrl)}`;

  const visibleWhales = showAllWhales ? whales.holders : whales.holders.slice(0, 6);
  const visibleKols = showAllKols ? kols.signals : kols.signals.slice(0, 4);

  return (
    <div className="space-y-5">
      <SearchBar initialValue={mint} compact />

      {error && (
        <div className="rounded-xl border border-pink/40 bg-pink/10 px-4 py-2.5 text-xs text-pink">
          Refresh notice: {error.message}
        </div>
      )}

      {map.meta.degradedReason && (
        <div className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-2.5 text-xs text-gold">
          {map.meta.degradedReason}
        </div>
      )}

      {/* Hero Token + One-Line Verdict Card */}
      <section className="card p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            <TokenLogo image={token.image} mint={mint} symbol={token.symbol} size={56} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="display truncate text-2xl text-fg sm:text-3xl">
                  ${token.symbol}
                </h1>
                <span className="truncate text-sm text-mute">{token.name}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mute">
                <span className="num text-fg/90">{shortAddr(mint, 5)}</span>
                <a
                  href={`https://solscan.io/token/${mint}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-lime"
                >
                  Solscan ↗
                </a>
                <a
                  href={`https://www.geckoterminal.com/solana/tokens/${mint}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-lime"
                >
                  GeckoTerminal ↗
                </a>
                <span>Updated {ago(map.computedAt)}</span>
              </div>
            </div>
          </div>

          {/* Share & Refresh buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={xIntentUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-fg px-3.5 py-2 text-xs font-extrabold text-bg transition hover:bg-lime"
            >
              Share on X
            </a>
            <button
              type="button"
              onClick={copyLink}
              className="cursor-pointer rounded-xl border border-line bg-panel2 px-3 py-2 text-xs font-semibold text-fg transition hover:border-lime/50"
            >
              {copied ? "Copied!" : "Copy link"}
            </button>
            <button
              type="button"
              onClick={() => refreshMap()}
              disabled={refreshing}
              className="cursor-pointer rounded-xl border border-line bg-navy px-3 py-2 text-xs font-semibold text-mute transition hover:border-lime/50 hover:text-fg disabled:opacity-50"
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        {/* Price / Stats row */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
            <div className="text-[11px] text-mute">Price</div>
            <div className="num text-base font-bold text-fg">{fmtPrice(token.priceUsd)}</div>
          </div>
          <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
            <div className="text-[11px] text-mute">Market Cap / FDV</div>
            <div className="num text-base font-bold text-fg">{fmtUsd(token.marketCapUsd)}</div>
          </div>
          <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
            <div className="text-[11px] text-mute">Pool Liquidity</div>
            <div className="num text-base font-bold text-fg">{fmtUsd(token.liquidityUsd)}</div>
          </div>
          <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
            <div className="text-[11px] text-mute">24h Volume</div>
            <div className="num text-base font-bold text-fg">{fmtUsd(token.volume24hUsd)}</div>
          </div>
        </div>

        {/* ONE-LINE HISTORICAL SUMMARY */}
        <div className="mt-4 rounded-2xl border border-lime/35 bg-gradient-to-r from-lime/12 via-panel2/80 to-pink/12 px-4 py-3.5">
          <div className="text-[11px] font-bold uppercase tracking-widest text-lime">
            Historical Pattern Summary
          </div>
          <p className="mt-1 text-base font-extrabold leading-snug text-fg sm:text-xl">
            {map.verdict}
          </p>
          <p className="mt-2 text-xs text-mute">
            Historical pattern — not a prediction or financial advice.{" "}
            <Link href="/accuracy" className="font-semibold text-fg/80 underline decoration-line underline-offset-2 hover:text-lime">
              See backtest results →
            </Link>
          </p>
        </div>

        {/* 3 Small Signal Chips */}
        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-3">
          {/* Chip 1: Top Holder History */}
          <div className="rounded-xl border border-gold/30 bg-gold/5 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-gold">
              <span>Past Exit Habits</span>
              <span className="num text-mute">{whales.analyzedCount} profiled</span>
            </div>
            <div className="mt-1 text-sm font-bold text-fg">
              {whales.nextWall
                ? whales.nextWall.inSellZone
                  ? `${fmtSupplyPct(whales.inSellZoneSupplyPct)} past historical exit levels`
                  : `Nearest cluster ${fmtPct(whales.nextWall.pctFromCurrent, 0)} (${fmtSupplyPct(whales.nextWall.supplyPct)})`
                : "No holder cost-basis history"}
            </div>
            <div className="mt-0.5 text-[11px] text-mute">
              {whales.coveredSupplyPct > 0
                ? `${fmtSupplyPct(whales.coveredSupplyPct)} supply (${fmtUsd(whales.coveredValueUsd)}) · own wallet history`
                : "Top holders are CEX/LP or untracked"}
            </div>
          </div>

          {/* Chip 2: KOL Past-Call Pattern */}
          <div className="rounded-xl border border-cyan/30 bg-cyan/5 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-cyan">
              <span>KOL Past-Call Pattern</span>
              <span className="num text-mute">
                {kols.recent7dCalls} in 7d · {kols.totalCallsAllTime} all-time
              </span>
            </div>
            <div className="mt-1 text-sm font-bold text-fg">
              {kols.headlineMin != null
                ? `Past median peak ${fmtDurMin(kols.headlineMin)} · ${fmtPct(kols.headlinePeakRet, 0)}`
                : "No tracked KOL calls"}
            </div>
            <div className="mt-0.5 text-[11px] text-mute">
              {kols.headlineRet24h != null
                ? `Historical 24h median after calls: ${fmtPct(kols.headlineRet24h, 0)}`
                : "Public Telegram KOL feed (493 channels)"}
            </div>
          </div>

          {/* Chip 3: Graduation History */}
          <div
            className={`rounded-xl border px-3.5 py-2.5 ${
              crowd.applicable
                ? "border-lime/30 bg-lime/5"
                : "border-line/70 bg-bg/40"
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-lime">
              <span className={crowd.applicable ? "text-lime" : "text-mute"}>Graduation History</span>
              <span className="num text-mute">
                {crowd.applicable ? `n=${crowd.n} grads` : "pump.fun <48h"}
              </span>
            </div>
            <div className="mt-1 text-sm font-bold text-fg">
              {crowd.applicable
                ? `${Math.round(crowd.heldPct * 100)}% of similar past grads held`
                : "Not applicable"}
            </div>
            <div className="mt-0.5 text-[11px] text-mute">
              {crowd.applicable
                ? `Historical cohort: ${crowd.ageBucket} · ${crowd.mcapBucket} mcap`
                : crowd.reason || "Applies to fresh pump.fun graduates (<48h)"}
            </div>
          </div>
        </div>
      </section>

      {/* ONE Unified Sell-Map Chart */}
      <SellMapChart map={map} />

      {/* Whale Cards List (Collapsible) */}
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-fg">
              Past Exit Habits of Today&apos;s Top Holders ({whales.holders.length})
            </h2>
            <p className="mt-0.5 text-xs text-mute">
              Where these wallets took profit on past tokens (their own history). Scanned {whales.totalScanned} top holders · filtered {whales.filteredOut} non-trader accounts
              ({whales.filteredReasons.noAvgBuy} no cost-basis/CEX/LP, {whales.filteredReasons.programOrPool} Solana program vaults) · prior{" "}
              <span className="num">{fmtMult(whales.populationPriorMult)}</span>
            </p>
          </div>
          <CgBadge />
        </div>

        {whales.holders.length === 0 ? (
          <div className="mt-4 rounded-xl border border-line/70 bg-bg/50 p-4 text-sm text-mute">
            CoinGecko returned no individual trader cost-basis rows for this token&apos;s top holders (common on CEX-heavy or very old tokens).
          </div>
        ) : (
          <>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleWhales.map((w) => (
                <div
                  key={w.wallet}
                  className={`rounded-xl border p-3.5 ${
                    w.inSellZone
                      ? "border-pink/40 bg-pink/5"
                      : "border-line/80 bg-bg/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={`https://solscan.io/account/${w.wallet}`}
                      target="_blank"
                      rel="noreferrer"
                      className="num text-xs font-bold text-fg hover:text-lime"
                    >
                      {shortAddr(w.wallet, 5)} ↗
                    </a>
                    <span
                      className={`num rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        w.inSellZone
                          ? "bg-pink/20 text-pink"
                          : "bg-gold/15 text-gold"
                      }`}
                    >
                      {w.inSellZone ? "AT/BELOW SPOT" : fmtPct(w.pctFromCurrent, 0)}
                    </span>
                  </div>

                  <div className="mt-2 flex items-baseline justify-between text-xs">
                    <span className="text-mute">
                      Holds <strong className="num text-fg">{fmtSupplyPct(w.supplyPct)}</strong>{" "}
                      <span className="num">({fmtUsd(w.valueUsd)})</span>
                    </span>
                    <span className="num text-mute">
                      Entry {fmtPrice(w.avgBuyPriceUsd)}
                    </span>
                  </div>

                  <div className="mt-2 rounded-lg bg-panel2/70 px-2.5 py-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-mute">Entry × past habit</span>
                      <span className="num font-bold text-fg">
                        {fmtPrice(w.projectedSellPriceUsd)}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-mute">
                      Past median profit exit:{" "}
                      <strong className="num text-lime">{fmtMult(w.habit.effectiveMult)}</strong>
                      {w.habit.usedPrior ? " (prior-shrunk)" : ` (${w.habit.nWins} wins)`}
                      {w.habit.ridesToZeroRate != null
                        ? ` · rides to zero ${Math.round(w.habit.ridesToZeroRate * 100)}%`
                        : ""}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {whales.holders.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllWhales((v) => !v)}
                className="mt-3 w-full cursor-pointer rounded-xl border border-line bg-panel2/60 py-2 text-xs font-bold text-fg transition hover:border-lime/50"
              >
                {showAllWhales
                  ? "Show fewer whales"
                  : `Show all ${whales.holders.length} profiled whales`}
              </button>
            )}
          </>
        )}
      </section>

      {/* KOL Past-Call Pattern List (shown when tracked KOLs called it) */}
      {kols.signals.length > 0 && (
        <section className="card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-fg">
                KOL Calls &amp; Past-Call Pattern ({kols.signals.length})
              </h2>
              <p className="mt-0.5 text-xs text-mute">
                Source: public Telegram channel posts (HitShit dataset, 19,078 scored past calls). Shrinks to population prior (~45m) when n &lt; 10. Historical — not a prediction.
              </p>
            </div>
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {visibleKols.map((k) => (
              <div
                key={`${k.channel}-${k.shillTsSec}`}
                className="flex items-start gap-3 rounded-xl border border-line/80 bg-bg/50 p-3"
              >
                <TokenLogo
                  image={k.avatarUrl}
                  mint={k.channel}
                  symbol={k.displayName.slice(0, 2)}
                  size={40}
                  ringClass="ring-cyan/50"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="truncate text-sm font-bold text-fg">
                      {k.displayName}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        k.windowStatus === "active"
                          ? "bg-pink/20 text-pink"
                          : k.windowStatus === "upcoming"
                            ? "bg-cyan/20 text-cyan"
                            : "bg-panel2 text-mute"
                      }`}
                    >
                      {k.windowStatus === "active"
                        ? "in past IQR"
                        : k.windowStatus === "upcoming"
                          ? "before past IQR"
                          : "past IQR"}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-mute">
                    @{k.channel} · called {ago(k.shillTs)}
                    {k.priceAtCall ? ` at ${fmtPrice(k.priceAtCall)}` : ""}
                  </div>
                  <div className="mt-1.5 text-xs text-fg/90">
                    Past calls median peak:{" "}
                    <strong className="num text-cyan">{fmtDurMin(k.medTimeToPeakMin)}</strong>{" "}
                    (IQR {k.p25TimeToPeakMin}–{k.p75TimeToPeakMin}m) at{" "}
                    <strong className="num text-lime">{fmtPct(k.medPeakRet, 0)}</strong> · past 24h{" "}
                    <span className="num text-pink">{fmtPct(k.medRet24h, 0)}</span>
                    <span className="text-mute">
                      {" "}
                      ({k.scored} calls{k.usedPrior ? ", shrunk" : ""})
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {kols.signals.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllKols((v) => !v)}
              className="mt-3 w-full cursor-pointer rounded-xl border border-line bg-panel2/60 py-2 text-xs font-bold text-fg transition hover:border-cyan/50"
            >
              {showAllKols ? "Show fewer KOLs" : `Show all ${kols.signals.length} KOL calls`}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
