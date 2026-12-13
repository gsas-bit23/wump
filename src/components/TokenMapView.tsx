"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import SearchBar from "./SearchBar";
import TokenChart from "./TokenChart";
import WumpMascot, { TokenLogo } from "./WumpMascot";
import CgBadge from "./CgBadge";
import {
  ago,
  fmtMult,
  fmtPct,
  fmtPrice,
  fmtShortDur,
  fmtSupplyPct,
  fmtUsd,
  fmtWindow,
  shortAddr,
} from "@/lib/format";
import type { CrowdHold, KolCallSignal, SellMap } from "@/lib/types";

const LOADING_STEPS = [
  "Finding tracked callers who posted this token...",
  "Placing each caller's past-peak window...",
  "Checking pump.fun graduation odds (Helius)...",
  "Reading top holders' cost basis (CoinGecko)...",
];

const HOLD_STYLE: Record<string, { label: string; cls: string }> = {
  low: { label: "LOW", cls: "border-pink/50 bg-pink/15 text-pink" },
  medium: { label: "MED", cls: "border-gold/50 bg-gold/15 text-gold" },
  high: { label: "HIGH", cls: "border-lime/50 bg-lime/15 text-lime" },
};

function windowStatusText(k: KolCallSignal, nowSec: number): string {
  if (k.windowStatus === "active") return "inside the window now";
  if (k.windowStatus === "upcoming") return `window opens in ${fmtShortDur((k.windowStartSec - nowSec) / 60)}`;
  return `window closed ${ago(k.windowEndSec * 1000)}`;
}

function HoldCard({ crowd }: { crowd: CrowdHold }) {
  const style = crowd.bucket ? HOLD_STYLE[crowd.bucket] : null;
  return (
    <div className="card flex flex-col p-4 sm:p-5">
      <h2 className="display text-xl text-fg">Will it hold?</h2>
      {style ? (
        <>
          <div className="mt-3 flex items-center gap-3">
            <span className={`display rounded-2xl border px-4 py-1.5 text-3xl ${style.cls}`}>{style.label}</span>
            <span className="text-xs leading-snug text-mute">
              odds it held its graduation price 1 h later
            </span>
          </div>
          <p className="mt-3 text-xs text-mute">
            {crowd.outcomeWindowPassed
              ? `Judged at graduation (${ago(crowd.graduatedAt)}); the 1 h outcome has already happened.`
              : `Judged at graduation (${ago(crowd.graduatedAt)}).`}
          </p>
        </>
      ) : (
        <>
          <div className="mt-3">
            <span className="display rounded-2xl border border-line bg-panel2 px-4 py-1.5 text-2xl text-mute">no data</span>
          </div>
          <p className="mt-3 text-xs text-mute">{crowd.reason ?? "Only for pump.fun graduates in the POD feed."}</p>
        </>
      )}
      <Link href="/accuracy#crowd" className="mt-auto pt-3 text-[11px] font-semibold text-mute underline decoration-line underline-offset-2 hover:text-lime">
        Calibration caveat →
      </Link>
    </div>
  );
}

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
  const [focusChannel, setFocusChannel] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refreshMap = useCallback(async () => {
    setError(null);
    setRefreshing(true);
    try {
      const res = await fetch(`/api/map/${encodeURIComponent(mint)}?refresh=1`);
      const data = (await res.json()) as { ok?: boolean; map?: SellMap; error?: string; code?: string };
      if (!res.ok || !data.ok || !data.map) {
        setError({ message: data.error || "Failed to load this token.", code: data.code });
      } else {
        setMap(data.map);
      }
    } catch {
      setError({ message: "Network error while loading this token.", code: "NETWORK" });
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
          setError({ message: data.error || "Failed to load this token.", code: data.code });
        } else {
          setMap(data.map);
        }
      } catch {
        if (!cancelled) {
          setError({ message: "Network error while loading this token.", code: "NETWORK" });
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
          <h1 className="display mt-4 text-2xl text-fg">Checking callers, hold odds &amp; holders...</h1>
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
                : "Couldn't load this token"}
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
  const hist = whales.history;
  const nowSec = Math.floor(Date.parse(map.computedAt) / 1000);
  const focus = kols.signals.find((k) => k.channel === focusChannel) ?? kols.headline;
  const shareUrl =
    typeof window !== "undefined" ? window.location.href : `https://wump.vercel.app/t/${mint}`;
  const tweetText = `$${token.symbol} on wump:\n${map.verdict}\n\nData by @coingecko API`;
  const xIntentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(shareUrl)}`;
  const visibleWhales = showAllWhales ? whales.holders : whales.holders.slice(0, 5);
  const h = kols.headline;

  return (
    <div className="space-y-4">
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

      {/* Token header */}
      <section className="card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <TokenLogo image={token.image} mint={mint} symbol={token.symbol} size={48} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-2">
                <h1 className="display truncate text-2xl text-fg sm:text-3xl">${token.symbol}</h1>
                <span className="truncate text-sm text-mute">{token.name}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mute">
                <span className="num text-fg/90">{fmtPrice(token.priceUsd)}</span>
                <span>mcap {fmtUsd(token.marketCapUsd)}</span>
                <span>liq {fmtUsd(token.liquidityUsd)}</span>
                <a href={`https://solscan.io/token/${mint}`} target="_blank" rel="noreferrer" className="num hover:text-lime">
                  {shortAddr(mint, 4)} ↗
                </a>
              </div>
            </div>
          </div>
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
      </section>

      {/* HERO: caller timing + hold odds */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-4 sm:p-5 lg:col-span-2">
          <h2 className="display text-xl text-fg sm:text-2xl">When do callers usually dump?</h2>
          {h ? (
            <div className="mt-3 flex items-start gap-3">
              <TokenLogo image={h.avatarUrl} mint={h.channel} symbol={h.displayName.slice(0, 2)} size={44} ringClass="ring-cyan/50" />
              <div className="min-w-0">
                <div className="text-sm text-mute">
                  <span className="font-bold text-fg">{h.displayName}</span> called it {ago(h.shillTs)}
                </div>
                <p className="mt-1 text-lg font-extrabold leading-snug text-fg sm:text-2xl">
                  {h.source === "kol" ? "Their past calls usually peaked " : "Tracked calls usually peak "}
                  <span className="text-cyan">{fmtWindow(h.windowStartMin, h.windowEndMin)}</span> after posting
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`rounded-full px-2 py-0.5 font-bold ${
                      h.windowStatus === "active" ? "bg-pink/20 text-pink" : h.windowStatus === "upcoming" ? "bg-cyan/20 text-cyan" : "bg-panel2 text-mute"
                    }`}
                  >
                    {windowStatusText(h, nowSec)}
                  </span>
                  <span className="text-mute">
                    {h.source === "kol" ? `from ${h.nHistory} past calls` : `only ${h.nHistory} past calls from this caller, so all-caller window`}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <p className="text-lg font-bold text-fg">No tracked caller posted this token.</p>
              {kols.pooledWindow && (
                <p className="mt-1 text-sm text-mute">
                  For reference, half of all {kols.pooledCalls.toLocaleString("en-US")} tracked calls peaked{" "}
                  {fmtWindow(kols.pooledWindow.startMin, kols.pooledWindow.endMin)} after posting.
                </p>
              )}
            </div>
          )}
          <Link href="/accuracy#kol" className="mt-3 inline-block text-[11px] font-semibold text-mute underline decoration-line underline-offset-2 hover:text-lime">
            Tested: caller windows caught the 24 h peak 57% vs 45% for a generic window →
          </Link>
        </section>
        <HoldCard crowd={crowd} />
      </div>

      {/* One-line verdict */}
      <div className="rounded-2xl border border-lime/35 bg-gradient-to-r from-lime/10 via-panel2/80 to-cyan/10 px-4 py-3">
        <p className="text-sm font-extrabold leading-snug text-fg sm:text-base">{map.verdict}</p>
        <p className="mt-1 text-[11px] text-mute">Past patterns, not financial advice.</p>
      </div>

      <TokenChart map={map} focus={focus} />

      {/* All callers */}
      {kols.signals.length > 0 && (
        <section className="card p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-fg">Callers on this token ({kols.uniqueKolsAllTime})</h2>
            <span className="text-[11px] text-mute">
              {kols.recent7dCalls} calls in 7d · {kols.totalCallsAllTime} all-time · tap to show on chart
            </span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {kols.signals.map((k) => {
              const active = focus?.channel === k.channel;
              return (
                <button
                  type="button"
                  key={k.channel}
                  onClick={() => setFocusChannel(k.channel)}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                    active ? "border-cyan/60 bg-cyan/10" : "border-line/80 bg-bg/50 hover:border-cyan/40"
                  }`}
                >
                  <TokenLogo image={k.avatarUrl} mint={k.channel} symbol={k.displayName.slice(0, 2)} size={34} ringClass="ring-cyan/40" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-fg">{k.displayName}</span>
                      <span className="num shrink-0 text-sm font-bold text-cyan">{fmtWindow(k.windowStartMin, k.windowEndMin)}</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-mute">
                      <span className="truncate">called {ago(k.shillTs)}</span>
                      <span className="shrink-0">{k.source === "kol" ? `${k.nHistory} past calls` : "all-caller window"}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Whales: descriptive only */}
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-fg">How these holders exited before</h2>
          <CgBadge />
        </div>
        {hist.profiled === 0 ? (
          <p className="mt-3 rounded-xl border border-line/70 bg-bg/50 p-4 text-sm text-mute">
            No cost-basis data for this token&apos;s top holders (common for CEX/LP-heavy tokens).
          </p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
                <div className="text-[11px] text-mute">Underwater</div>
                <div className="num text-base font-bold text-fg">
                  {hist.underwaterCount}/{hist.profiled}
                </div>
                <div className="num text-[11px] text-mute">{fmtSupplyPct(hist.underwaterSupplyPct)} supply</div>
              </div>
              <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
                <div className="text-[11px] text-mute">Price vs median cost</div>
                <div className={`num text-base font-bold ${hist.medianCostVsPrice != null && hist.medianCostVsPrice < 0 ? "text-pink" : "text-lime"}`}>
                  {fmtPct(hist.medianCostVsPrice, 0)}
                </div>
                <div className="num text-[11px] text-mute">cost {fmtPrice(hist.medianCostBasisUsd)}</div>
              </div>
              <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
                <div className="text-[11px] text-mute">Past exits (median)</div>
                <div className="num text-base font-bold text-fg">{fmtMult(hist.medianPastExitMult)}</div>
                <div className="num text-[11px] text-mute">{hist.holdersWithExitHistory} wallets</div>
              </div>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="text-[11px] uppercase tracking-wider text-mute">
                  <tr>
                    <th className="py-1.5 pr-2 font-semibold">Wallet</th>
                    <th className="py-1.5 pr-2 font-semibold">Holds</th>
                    <th className="py-1.5 pr-2 font-semibold">Cost basis</th>
                    <th className="py-1.5 pr-2 font-semibold">Price vs cost</th>
                    <th className="py-1.5 pr-2 font-semibold">Past exits</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleWhales.map((w) => {
                    const vs = token.priceUsd && w.avgBuyPriceUsd > 0 ? token.priceUsd / w.avgBuyPriceUsd - 1 : null;
                    return (
                      <tr key={w.wallet} className="border-t border-line/60">
                        <td className="py-1.5 pr-2">
                          <a href={`https://solscan.io/account/${w.wallet}`} target="_blank" rel="noreferrer" className="num font-semibold text-fg hover:text-lime">
                            {shortAddr(w.wallet, 4)}
                          </a>
                        </td>
                        <td className="num py-1.5 pr-2 text-fg/90">{fmtSupplyPct(w.supplyPct)}</td>
                        <td className="num py-1.5 pr-2 text-fg/90">{fmtPrice(w.avgBuyPriceUsd)}</td>
                        <td className={`num py-1.5 pr-2 font-semibold ${vs != null && vs < 0 ? "text-pink" : "text-lime"}`}>{fmtPct(vs, 0)}</td>
                        <td className="num py-1.5 pr-2 text-fg/90">
                          {w.habit.medExitMult != null && w.habit.nClosed > 0 ? `${fmtMult(w.habit.medExitMult)} (${w.habit.nClosed} tokens)` : "–"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {whales.holders.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllWhales((v) => !v)}
                className="mt-2 w-full cursor-pointer rounded-xl border border-line bg-panel2/60 py-1.5 text-xs font-bold text-fg transition hover:border-lime/50"
              >
                {showAllWhales ? "Show fewer" : `Show all ${whales.holders.length} holders`}
              </button>
            )}
            <p className="mt-2 text-[11px] text-mute">
              Descriptive only. &ldquo;Past exits&rdquo; = each wallet&apos;s median sell/buy multiple on its other tokens. Exit levels did not predict where holders sell
              (0.8× random in our test){" "}
              <Link href="/accuracy#whales" className="underline decoration-line underline-offset-2 hover:text-lime">
                details →
              </Link>
            </p>
          </>
        )}
      </section>
    </div>
  );
}
