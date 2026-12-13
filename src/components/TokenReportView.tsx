"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import SearchBar from "./SearchBar";
import TokenChart from "./TokenChart";
import WumpMascot, { TokenLogo } from "./WumpMascot";
import CgBadge from "./CgBadge";
import {
  ago,
  fmtPrice,
  fmtShortDur,
  fmtUsd,
  fmtWindow,
  shortAddr,
} from "@/lib/format";
import type { CrowdHold, KolCallSignal, TokenReport } from "@/lib/types";

const LOADING_STEPS = [
  "Loading live Solana price, pool & candles (CoinGecko)...",
  "Finding tracked callers who posted this token...",
  "Placing each caller's past-peak window (K3)...",
  "Checking pump.fun graduation hold odds (Helius C2)...",
];

const HOLD_STYLE: Record<string, { label: string; cls: string }> = {
  low: { label: "LOW", cls: "border-pink/50 bg-pink/15 text-pink" },
  medium: { label: "MED", cls: "border-gold/50 bg-gold/15 text-gold" },
  high: { label: "HIGH", cls: "border-lime/50 bg-lime/15 text-lime" },
};

function fmtDex(dex: string | null): string {
  if (!dex) return "–";
  return dex.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function windowStatusText(k: KolCallSignal, nowSec: number): string {
  if (k.windowStatus === "active") return "inside the window now";
  if (k.windowStatus === "upcoming") return `window opens in ${fmtShortDur((k.windowStartSec - nowSec) / 60)}`;
  return `window closed ${ago(k.windowEndSec * 1000)}`;
}

function HcBadge({ text, href }: { text: string; href: string }) {
  return (
    <Link
      href={href}
      title="Pre-registered high-confidence rule, passed held-out TEST + CONFIRM. Live results on /track."
      className="inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold/15 px-2 py-0.5 text-[11px] font-bold text-gold hover:border-gold"
    >
      <span aria-hidden="true">★</span> {text}
    </Link>
  );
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
          {crowd.highConfidence ? (
            <div className="mt-3">
              <HcBadge
                text={crowd.outcomeWindowPassed ? "High-confidence: at graduation the model was confident it would hold" : "High-confidence: likely to hold"}
                href="/track"
              />
            </div>
          ) : null}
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
        Calibration &amp; method →
      </Link>
    </div>
  );
}

export default function TokenReportView({
  mint,
  initialReport,
}: {
  mint: string;
  initialReport: TokenReport | null;
}) {
  const [report, setReport] = useState<TokenReport | null>(initialReport);
  const [loading, setLoading] = useState(!initialReport);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [focusChannel, setFocusChannel] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refreshReport = useCallback(async () => {
    setError(null);
    setRefreshing(true);
    try {
      const res = await fetch(`/api/map/${encodeURIComponent(mint)}?refresh=1`);
      const data = (await res.json()) as { ok?: boolean; report?: TokenReport; map?: TokenReport; error?: string; code?: string };
      const payload = data.report ?? data.map;
      if (!res.ok || !data.ok || !payload) {
        setError({ message: data.error || "Failed to load this token.", code: data.code });
      } else {
        setReport(payload);
      }
    } catch {
      setError({ message: "Network error while loading this token.", code: "NETWORK" });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mint]);

  useEffect(() => {
    if (initialReport) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/map/${encodeURIComponent(mint)}`);
        const data = (await res.json()) as { ok?: boolean; report?: TokenReport; map?: TokenReport; error?: string; code?: string };
        if (cancelled) return;
        const payload = data.report ?? data.map;
        if (!res.ok || !data.ok || !payload) {
          setError({ message: data.error || "Failed to load this token.", code: data.code });
        } else {
          setReport(payload);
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
  }, [initialReport, mint]);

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

  if (loading && !report) {
    return (
      <div className="space-y-6">
        <SearchBar initialValue={mint} compact />
        <div className="card flex flex-col items-center justify-center px-6 py-14 text-center">
          <WumpMascot size={82} />
          <h1 className="display mt-4 text-2xl text-fg">Checking callers &amp; hold odds...</h1>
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

  if (error && !report) {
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
              onClick={() => refreshReport()}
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

  if (!report) return null;

  const { token, kols, crowd } = report;
  const nowSec = Math.floor(Date.parse(report.computedAt) / 1000);
  const focus = kols.signals.find((k) => k.channel === focusChannel) ?? kols.headline;
  const shareUrl =
    typeof window !== "undefined" ? window.location.href : `https://wump.vercel.app/t/${mint}`;
  const tweetText = `$${token.symbol} on wump:\n${report.verdict}\n\nData by @coingecko API`;
  const xIntentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(shareUrl)}`;
  const h = kols.headline;

  return (
    <div className="space-y-4">
      <SearchBar initialValue={mint} compact />

      {error && (
        <div className="rounded-xl border border-pink/40 bg-pink/10 px-4 py-2.5 text-xs text-pink">
          Refresh notice: {error.message}
        </div>
      )}
      {report.meta.degradedReason && (
        <div className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-2.5 text-xs text-gold">
          {report.meta.degradedReason}
        </div>
      )}

      {/* Token header + CoinGecko market stats */}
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
                <a href={`https://solscan.io/token/${mint}`} target="_blank" rel="noreferrer" className="num hover:text-lime">
                  {shortAddr(mint, 6)} ↗
                </a>
                {token.poolAddress && (
                  <a
                    href={`https://www.geckoterminal.com/solana/pools/${token.poolAddress}`}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-lime"
                  >
                    Pool on GeckoTerminal ↗
                  </a>
                )}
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
              onClick={() => refreshReport()}
              disabled={refreshing}
              className="cursor-pointer rounded-xl border border-line bg-navy px-3 py-2 text-xs font-semibold text-mute transition hover:border-lime/50 hover:text-fg disabled:opacity-50"
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Price</div>
            <div className="num mt-0.5 text-sm font-bold text-fg">{fmtPrice(token.priceUsd)}</div>
          </div>
          <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Market cap</div>
            <div className="num mt-0.5 text-sm font-bold text-fg">{fmtUsd(token.marketCapUsd)}</div>
          </div>
          <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Liquidity</div>
            <div className="num mt-0.5 text-sm font-bold text-fg">{fmtUsd(token.liquidityUsd)}</div>
          </div>
          <div className="rounded-xl border border-line/70 bg-bg/50 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">24h volume</div>
            <div className="num mt-0.5 text-sm font-bold text-fg">{fmtUsd(token.volume24hUsd)}</div>
          </div>
          <div className="col-span-2 rounded-xl border border-line/70 bg-bg/50 px-3 py-2 sm:col-span-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Top pool / DEX</div>
            <div className="mt-0.5 truncate text-sm font-bold text-fg">{fmtDex(token.poolDex)}</div>
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-mute">
          <span>Live market stats &amp; pool liquidity</span>
          <CgBadge />
        </div>
      </section>

      {/* HERO: caller timing (K3) + hold odds (C2) */}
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
                  {h.highConfidence ? <HcBadge text="High-confidence window" href="/track" /> : null}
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
        <p className="text-sm font-extrabold leading-snug text-fg sm:text-base">{report.verdict}</p>
        <p className="mt-1 text-[11px] text-mute">Past patterns, not financial advice.</p>
      </div>

      <TokenChart report={report} focus={focus} />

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
                      <span className="truncate">
                        called {ago(k.shillTs)}
                        {k.highConfidence ? <span className="ml-1 font-bold text-gold" title="High-confidence window">★ HC</span> : null}
                      </span>
                      <span className="shrink-0">{k.source === "kol" ? `${k.nHistory} past calls` : "all-caller window"}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
