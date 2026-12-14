"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { m } from "motion/react";
import SearchBar from "./SearchBar";
import TokenChart from "./TokenChart";
import { TokenLogo } from "./TokenLogo";
import { SITE_URL } from "@/lib/site";
import { useNow } from "./motion/useNow";
import CgBadge from "./CgBadge";
import DialMark from "./DialMark";
import DumpDial from "./dial/DumpDial";
import HoldGauge from "./dial/HoldGauge";
import WindowStrip from "./token/WindowStrip";
import HcBadge from "./token/HcBadge";
import { ago, fmtPrice, fmtShortDur, fmtUsd, fmtWindow, shortAddr } from "@/lib/format";
import type { CrowdHold, KolCallSignal, TokenReport } from "@/lib/types";

const LOADING_STEPS = [
  "Loading live Solana price, pool & candles (CoinGecko)…",
  "Finding tracked callers who posted this token…",
  "Placing each caller's past-peak window (K3)…",
  "Checking pump.fun graduation hold odds (Helius C2)…",
];

const DIAL_STATUS = { inside: "INSIDE THE WINDOW NOW", before: "WINDOW NOT OPEN YET", after: "WINDOW HAS CLOSED" };

const EASE = [0.16, 1, 0.3, 1] as const;
/** CSS entrance (paints before hydration, so no LCP delay for SSR'd reports). */
const rise = (i: number) => ({ className: "fade-up", style: { ["--d" as string]: `${60 * i}ms` } });

function CallerDial({ k, nowSec, nowMs }: { k: KolCallSignal; nowSec: number; nowMs: number }) {
  const win = useMemo(() => ({ startMin: k.windowStartMin, endMin: k.windowEndMin }), [k.windowStartMin, k.windowEndMin]);
  return (
    <DumpDial
      mode="token"
      window={win}
      elapsedMin={Math.max(0, (nowSec - k.shillTsSec) / 60)}
      statusText={DIAL_STATUS}
      ariaLabel={`Dump Dial for ${k.displayName}: window ${fmtWindow(k.windowStartMin, k.windowEndMin)} after the call; called ${ago(k.shillTs, nowMs)}`}
      className="mx-auto max-w-[380px]"
    />
  );
}

function fmtDex(dex: string | null): string {
  if (!dex) return "–";
  return dex.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function windowStatusText(k: KolCallSignal, nowSec: number, nowMs: number): string {
  if (k.windowStatus === "active") return "inside the window now";
  if (k.windowStatus === "upcoming") return `window opens in ${fmtShortDur((k.windowStartSec - nowSec) / 60)}`;
  return `window closed ${ago(k.windowEndSec * 1000, nowMs)}`;
}

function HoldCard({ crowd, nowMs }: { crowd: CrowdHold; nowMs: number }) {
  return (
    <section className="panel flex w-full flex-col p-5 sm:p-6" aria-labelledby="hold-h">
      <div className="flex items-center justify-between gap-2">
        <h2 id="hold-h" className="display text-3xl">
          Will it <span className="serif text-volt">hold?</span>
        </h2>
        <span className="label">C2</span>
      </div>
      {crowd.bucket ? (
        <>
          <HoldGauge bucket={crowd.bucket} className="mx-auto mt-4 w-full max-w-[300px]" title="Hold odds" />
          <p className="mt-1 text-center text-xs leading-snug text-dust">odds it held its graduation price 1 h later</p>
          {crowd.highConfidence ? (
            <div className="mt-3 flex justify-center">
              <HcBadge text={crowd.outcomeWindowPassed ? "At graduation: confident it would hold" : "High-confidence: likely to hold"} />
            </div>
          ) : null}
          <p className="label mt-4 text-center normal-case tracking-normal">
            {crowd.outcomeWindowPassed
              ? `Judged at graduation (${ago(crowd.graduatedAt, nowMs)}); the 1 h outcome has already happened.`
              : `Judged at graduation (${ago(crowd.graduatedAt, nowMs)}).`}
          </p>
        </>
      ) : (
        <>
          <div className="relative mx-auto mt-4 w-full max-w-[300px] opacity-40">
            <HoldGauge bucket={null} title="Hold odds" />
          </div>
          <div className="mt-1 text-center">
            <span className="display text-3xl text-dust">no data</span>
          </div>
          <p className="mt-2 text-center text-xs text-dust">{crowd.reason ?? "Only for pump.fun graduates in the POD feed."}</p>
        </>
      )}
      <Link href="/accuracy#crowd" className="label link-u mt-auto self-start pt-4 text-dust hover:text-volt">
        Calibration &amp; method →
      </Link>
    </section>
  );
}

function Loading({ mint, step }: { mint: string; step: number }) {
  return (
    <div className="mx-auto min-h-[100svh] max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <SearchBar initialValue={mint} compact />
      <div className="panel flex flex-col items-center justify-center px-6 py-16 text-center" role="status" aria-live="polite">
        <div className="scale-[2.4] py-6">
          <DialMark size={40} />
        </div>
        <h1 className="display mt-6 text-4xl sm:text-5xl">
          Reading the <span className="serif text-molten">dial…</span>
        </h1>
        <ol className="mt-6 w-full max-w-md space-y-2 text-left">
          {LOADING_STEPS.map((s, i) => (
            <li key={s} className={`flex items-center gap-3 font-mono text-xs transition-colors duration-500 ${i <= step ? "text-bone" : "text-dust/50"}`}>
              <span className={`inline-block h-2 w-2 ${i < step ? "bg-volt" : i === step ? "live-dot bg-molten" : "bg-rule"}`} />
              {s}
            </li>
          ))}
        </ol>
        <div className="mt-6 h-[3px] w-full max-w-md overflow-hidden bg-ink-3">
          <div className="h-full origin-left bg-volt transition-transform duration-700" style={{ transform: `scaleX(${((step + 1) / LOADING_STEPS.length) * 0.92})` }} />
        </div>
        <p className="num mt-4 text-xs text-dust">{shortAddr(mint, 6)}</p>
      </div>
    </div>
  );
}

export default function TokenReportView({ mint, initialReport }: { mint: string; initialReport: TokenReport | null }) {
  const [report, setReport] = useState<TokenReport | null>(initialReport);
  const [loading, setLoading] = useState(!initialReport);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [focusChannel, setFocusChannel] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const nowMs = useNow(Date.parse(report?.computedAt ?? initialReport?.computedAt ?? "2026-12-01T00:00:00Z"));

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
        if (!cancelled) setError({ message: "Network error while loading this token.", code: "NETWORK" });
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
    const t = setInterval(() => setStepIdx((i) => Math.min(LOADING_STEPS.length - 1, i + 1)), 1500);
    return () => clearInterval(t);
  }, [loading]);

  function copyLink() {
    if (typeof window === "undefined") return;
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (loading && !report) return <Loading mint={mint} step={stepIdx} />;

  if (error && !report) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <SearchBar initialValue={mint} compact />
        <div className="panel mx-auto max-w-xl p-8 text-center">
          <div className="label text-molten">error · {error.code ?? "unknown"}</div>
          <h1 className="display mt-3 text-4xl">
            {error.code === "RATE_LIMITED" ? "Slow down, speedster" : error.code === "INVALID_MINT" ? "That's not a Solana mint" : "Couldn't load this token"}
          </h1>
          <p className="mt-3 text-sm text-dust">{error.message}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => refreshReport()} className="btn btn-volt px-4 py-2.5 text-xs">
              Try again <span className="arr">→</span>
            </button>
            <Link href="/" className="btn btn-ghost px-4 py-2.5 text-xs">
              Back home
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
  // same value on server and client (no hydration mismatch); always the public URL, never a preview/localhost one
  const shareUrl = `${SITE_URL}/t/${mint}`;
  const tweetText = `$${token.symbol} on wump:\n${report.verdict}\n\nData by @coingecko API`;
  const xIntentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(shareUrl)}`;
  const h = focus;
  const elapsed = (k: KolCallSignal) => Math.max(0, (nowSec - k.shillTsSec) / 60);
  const stats: [string, string][] = [
    ["Price", fmtPrice(token.priceUsd)],
    ["Market cap", fmtUsd(token.marketCapUsd)],
    ["Liquidity", fmtUsd(token.liquidityUsd)],
    ["24h volume", fmtUsd(token.volume24hUsd)],
    ["Top pool", fmtDex(token.poolDex)],
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-6 sm:py-8">
      <SearchBar initialValue={mint} compact />

      {error && <div className="border border-molten/50 bg-molten/10 px-4 py-2.5 font-mono text-xs text-molten">Refresh notice: {error.message}</div>}
      {report.meta.degradedReason && <div className="border border-amber/50 bg-amber/10 px-4 py-2.5 font-mono text-xs text-amber">{report.meta.degradedReason}</div>}

      {/* ── token header + live CoinGecko market readout ── */}
      <section {...rise(0)}>
        <div className="panel overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
          <div className="flex min-w-0 items-center gap-4">
            <TokenLogo image={token.image} mint={mint} symbol={token.symbol} size={56} ringClass="ring-rule" />
            <div className="min-w-0">
              <div className="label truncate">{token.name}</div>
              <h1 className="display truncate text-5xl sm:text-6xl">${token.symbol.replace(/^\$+/, "")}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 font-mono text-[11px] text-dust">
                <a href={`https://solscan.io/token/${mint}`} target="_blank" rel="noreferrer" className="link-u inline-flex min-h-6 items-center hover:text-bone">
                  {shortAddr(mint, 6)} ↗
                </a>
                {token.poolAddress && (
                  <a href={`https://www.geckoterminal.com/solana/pools/${token.poolAddress}`} target="_blank" rel="noreferrer" className="link-u inline-flex min-h-6 items-center hover:text-bone">
                    Pool on GeckoTerminal ↗
                  </a>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a href={xIntentUrl} target="_blank" rel="noreferrer" className="btn btn-volt px-3.5 py-2 text-[11px]" data-cursor="share">
              Share on X <span className="arr">↗</span>
            </a>
            <button type="button" onClick={copyLink} className="btn btn-ghost px-3 py-2 text-[11px]">
              {copied ? "Copied!" : "Copy link"}
            </button>
            <button type="button" onClick={() => refreshReport()} disabled={refreshing} className="btn btn-ghost px-3 py-2 text-[11px] text-dust">
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>
        <dl className="grid grid-cols-2 border-t border-rule sm:grid-cols-5">
          {stats.map(([k, v], i) => (
            <div key={k} className={`border-rule px-5 py-3 ${i % 2 === 1 ? "border-l" : ""} ${i >= 2 ? "border-t sm:border-t-0" : ""} sm:border-l sm:first:border-l-0 ${i === 4 ? "col-span-2 sm:col-span-1" : ""}`}>
              <dt className="label text-[10px]">{k}</dt>
              <dd className="num mt-1 truncate text-sm font-semibold text-bone sm:text-base">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-2.5">
          <span className="label text-[10px]">Live market stats &amp; pool liquidity</span>
          <CgBadge />
        </div>
        </div>
      </section>

      {/* ── K3 caller dial + C2 hold gauge ── */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section {...rise(1)} className="fade-up panel p-5 sm:p-6 lg:col-span-2" aria-labelledby="k3-h">
          <div className="flex items-center justify-between gap-2">
            <h2 id="k3-h" className="display text-3xl">
              When do callers <span className="serif text-molten">dump?</span>
            </h2>
            <span className="label">K3</span>
          </div>
          {h ? (
            <div className="mt-2 grid items-center gap-4 md:grid-cols-[1fr_1.05fr]">
              <CallerDial key={h.channel} k={h} nowSec={nowSec} nowMs={nowMs} />
              <div className="min-w-0">
                <div className="flex items-center gap-3">
                  <TokenLogo image={h.avatarUrl} mint={h.channel} symbol={h.displayName.slice(0, 2)} size={40} ringClass="ring-tide/50" />
                  <div className="min-w-0 text-sm text-dust">
                    <div className="truncate font-semibold text-bone">{h.displayName}</div>
                    called it {ago(h.shillTs, nowMs)}
                  </div>
                </div>
                <p className="mt-4 text-xl font-semibold leading-snug text-bone sm:text-2xl">
                  {h.source === "kol" ? "Their past calls usually peaked " : "Tracked calls usually peak "}
                  <span className="num whitespace-nowrap text-tide">{fmtWindow(h.windowStartMin, h.windowEndMin)}</span> after posting.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span
                    className={`border px-2 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.06em] ${
                      h.windowStatus === "active" ? "border-molten bg-molten text-ink" : h.windowStatus === "upcoming" ? "border-tide/60 text-tide" : "border-rule text-dust"
                    }`}
                  >
                    {windowStatusText(h, nowSec, nowMs)}
                  </span>
                  {h.highConfidence ? <HcBadge text="High-confidence window" /> : null}
                </div>
                <p className="mt-3 text-xs text-dust">
                  {h.source === "kol" ? `From ${h.nHistory} past calls by this caller.` : `Only ${h.nHistory} past calls from this caller, so this is the all-caller window.`}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-2 grid items-center gap-4 md:grid-cols-[1fr_1.05fr]">
              {kols.pooledWindow ? (
                <DumpDial
                  mode="token"
                  hand={false}
                  window={kols.pooledWindow}
                  ariaLabel={`Reference dial: half of all tracked calls peaked ${fmtWindow(kols.pooledWindow.startMin, kols.pooledWindow.endMin)} after posting`}
                  className="mx-auto max-w-[380px] opacity-70"
                />
              ) : null}
              <div>
                <p className="text-xl font-semibold text-bone">No tracked caller posted this token.</p>
                {kols.pooledWindow && (
                  <p className="mt-2 text-sm text-dust">
                    For reference, half of all {kols.pooledCalls.toLocaleString("en-US")} tracked calls peaked{" "}
                    <span className="num text-tide">{fmtWindow(kols.pooledWindow.startMin, kols.pooledWindow.endMin)}</span> after posting.
                  </p>
                )}
              </div>
            </div>
          )}
          <Link href="/accuracy#kol" className="label link-u mt-4 inline-block normal-case tracking-normal text-dust hover:text-volt">
            Tested: caller windows caught the 24 h peak 57% vs 45% for a generic window →
          </Link>
        </section>
        <div {...rise(2)} className="fade-up flex">
          <HoldCard crowd={crowd} nowMs={nowMs} />
        </div>
      </div>

      {/* ── verdict ── */}
      <div {...rise(3)} className="fade-up relative overflow-hidden border border-rule bg-ink-2 px-5 py-4">
        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-molten" />
        <div className="label text-molten">verdict</div>
        <p className="mt-1 text-base font-semibold leading-snug text-bone sm:text-lg">{report.verdict}</p>
        <p className="mt-1 text-[11px] text-dust">Past patterns, not financial advice.</p>
      </div>

      <div {...rise(4)}>
        <TokenChart report={report} focus={focus} />
      </div>

      {/* ── all callers ── */}
      {kols.signals.length > 0 && (
        <section className="panel p-5 sm:p-6" aria-labelledby="callers-h">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="callers-h" className="display text-2xl">
              Callers on this token <span className="num text-xl text-dust">({kols.uniqueKolsAllTime})</span>
            </h2>
            <span className="label normal-case tracking-normal">
              {kols.recent7dCalls} calls in 7d · {kols.totalCallsAllTime} all-time · tap to put on the dial
            </span>
          </div>
          <div className="mt-2 flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.08em] text-dust">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-4 bg-tide/70" /> window (0 → 24 h, log)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-[2px] bg-molten" /> now
            </span>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {kols.signals.map((k, i) => {
              const active = focus?.channel === k.channel;
              return (
                <m.button
                  type="button"
                  key={k.channel}
                  onClick={() => setFocusChannel(k.channel)}
                  aria-pressed={active}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.55, delay: Math.min(i, 8) * 0.05, ease: EASE }}
                  whileTap={{ scale: 0.985 }}
                  className={`flex cursor-pointer flex-col gap-2.5 border p-3 text-left transition-colors ${
                    active ? "border-tide bg-tide/[0.06]" : "border-rule bg-ink hover:border-bone/40"
                  }`}
                >
                  <div className="flex w-full items-center gap-3">
                    <TokenLogo image={k.avatarUrl} mint={k.channel} symbol={k.displayName.slice(0, 2)} size={32} ringClass="ring-rule" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-bone">{k.displayName}</span>
                        <span className="num shrink-0 text-sm font-semibold text-tide">{fmtWindow(k.windowStartMin, k.windowEndMin)}</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-dust">
                        <span className="truncate">
                          called {ago(k.shillTs, nowMs)}
                          {k.highConfidence ? (
                            <span className="ml-1.5 font-mono font-bold text-amber" title="High-confidence window">
                              ★ HC
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0">{k.source === "kol" ? `${k.nHistory} past calls` : "all-caller window"}</span>
                      </div>
                    </div>
                  </div>
                  <WindowStrip startMin={k.windowStartMin} endMin={k.windowEndMin} elapsedMin={elapsed(k)} active={active} delay={Math.min(i, 8) * 0.05} />
                </m.button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
