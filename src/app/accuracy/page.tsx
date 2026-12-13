import Link from "next/link";
import CgBadge from "@/components/CgBadge";
import { supaSelect } from "@/lib/db";
import { fmtPct, shortAddr } from "@/lib/format";
import type { BacktestSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

interface BacktestRowDb {
  category: string;
  mint: string;
  symbol: string | null;
  cohort: string | null;
  t_freeze: string | null;
  metric_json: Record<string, unknown>;
}

export default async function AccuracyPage() {
  const summaryRows = await supaSelect<{ run_id: string; computed_at: string; summary: BacktestSummary }>(
    "wump_backtest_summary?select=run_id,computed_at,summary&order=computed_at.desc&limit=1",
    60,
  ).catch(() => []);

  const latest = summaryRows[0];
  const bt = latest?.summary ?? null;
  const whaleRows = latest
    ? await supaSelect<BacktestRowDb>(
        `wump_backtest_rows?run_id=eq.${encodeURIComponent(latest.run_id)}&category=eq.whale_wall&select=category,mint,symbol,cohort,t_freeze,metric_json&order=id.desc&limit=30`,
        60,
      ).catch(() => [])
    : [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-lime">
              Reproducible Backtest
            </div>
            <h1 className="display mt-1 text-3xl text-fg sm:text-4xl">
              Does Wump actually work?
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-mute">
              Every historical-pattern layer is measured against naive/random baselines on real Solana tokens and published here as-is. Zero fabricated numbers.
            </p>
          </div>
          <CgBadge />
        </div>

        {/* Plain status callout */}
        <div className="mt-5 rounded-2xl border border-gold/45 bg-gold/10 px-4 py-3.5 text-sm text-fg">
          <strong className="text-gold">So far: no edge vs random.</strong>{" "}
          We&apos;re testing better methods; results will be published here. Until a method shows verified out-of-sample edge, Wump displays holder history strictly as descriptive past patterns — not predictions.
        </div>

        {!bt ? (
          <div className="mt-6 rounded-2xl border border-line bg-bg/60 p-6 text-sm text-mute">
            Backtest job has not written results yet. Run <code className="num text-fg">npm run backtest</code> to populate <code className="num text-fg">wump_backtest_summary</code>.
          </div>
        ) : (
          <>
            {/* Run metadata strip */}
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-line/70 bg-bg/60 px-4 py-2.5 text-xs text-mute">
              <span>
                Run ID: <strong className="num text-fg">{bt.runId}</strong>
              </span>
              <span>
                Computed: <strong className="num text-fg">{new Date(bt.computedAt).toUTCString()}</strong>
              </span>
              <span>
                Whale-wall tokens: <strong className="num text-fg">{bt.sample.whaleWallTokens}</strong>
              </span>
              <span>
                KOL calls tested: <strong className="num text-fg">{bt.sample.kolCallEvents.toLocaleString()}</strong>
              </span>
              <span>
                Graduations tested: <strong className="num text-fg">{bt.sample.crowdGraduations.toLocaleString()}</strong>
              </span>
              {bt.attestation && (
                <a
                  href={bt.attestation.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-lime hover:underline"
                >
                  Devnet Memo proof ↗
                </a>
              )}
            </div>

            {/* 3 Headline Layer Cards */}
            <div className="mt-5 grid gap-4 md:grid-cols-3">
              {/* Layer 1: Holder Exit-Habit Clusters */}
              <div className="rounded-2xl border border-gold/35 bg-gold/5 p-4">
                <div className="text-xs font-extrabold uppercase tracking-wider text-gold">
                  1. Holder Exit-Habit Clusters
                </div>
                <div className="num mt-2 text-3xl font-extrabold text-fg">
                  {bt.whaleWalls.sellVolLift.toFixed(2)}x
                </div>
                <div className="text-xs text-mute">
                  sell-volume lift within ±{Math.round(bt.whaleWalls.bandPct * 100)}% vs random levels
                </div>
                <div className="num mt-1 text-[11px] text-mute">
                  95% CI: [{bt.whaleWalls.sellVolLiftCi95[0].toFixed(2)}x, {bt.whaleWalls.sellVolLiftCi95[1].toFixed(2)}x] · n={bt.whaleWalls.nTokens} tokens
                </div>

                <div className="mt-3 space-y-1.5 border-t border-line/60 pt-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-mute">Habit-cluster sell share</span>
                    <span className="num font-semibold text-fg">
                      {fmtPct(bt.whaleWalls.predictedSellVolShare, 1, false)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-mute">Random-level baseline</span>
                    <span className="num text-mute">
                      {fmtPct(bt.whaleWalls.randomBaselineSellVolShare, 1, false)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-mute">Price stall/reversal at wall</span>
                    <span className="num font-semibold text-fg">
                      {fmtPct(bt.whaleWalls.wallReversalRate, 1, false)} vs {fmtPct(bt.whaleWalls.randomReversalRate, 1, false)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-mute">Reversal lift (95% CI)</span>
                    <span className="num font-semibold text-gold">
                      {bt.whaleWalls.reversalLift.toFixed(2)}x [{bt.whaleWalls.reversalLiftCi95[0].toFixed(2)}, {bt.whaleWalls.reversalLiftCi95[1].toFixed(2)}]
                    </span>
                  </div>
                </div>
              </div>

              {/* Layer 2: KOL Past-Call Pattern */}
              <div className="rounded-2xl border border-cyan/35 bg-cyan/5 p-4">
                <div className="text-xs font-extrabold uppercase tracking-wider text-cyan">
                  2. KOL Past-Call Pattern
                </div>
                <div className="num mt-2 text-3xl font-extrabold text-fg">
                  {bt.kolWindows.lift.toFixed(2)}x
                </div>
                <div className="text-xs text-mute">
                  in-IQR peak hit rate vs global median baseline
                </div>
                <div className="num mt-1 text-[11px] text-mute">
                  95% CI: [{bt.kolWindows.liftCi95[0].toFixed(2)}x, {bt.kolWindows.liftCi95[1].toFixed(2)}x] · n={bt.kolWindows.nEvents.toLocaleString()} calls
                </div>

                <div className="mt-3 space-y-1.5 border-t border-line/60 pt-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-mute">Per-KOL IQR hit</span>
                    <span className="num font-semibold text-fg">
                      {fmtPct(bt.kolWindows.kolWindowHitRate, 1, false)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-mute">Global-prior baseline</span>
                    <span className="num text-mute">
                      {fmtPct(bt.kolWindows.globalMedianHitRate, 1, false)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-mute">Median |time error| (KOL)</span>
                    <span className="num font-semibold text-cyan">
                      {Math.round(bt.kolWindows.medianAbsTimeErrMin)} min
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-mute">Median |time error| (global)</span>
                    <span className="num text-mute">
                      {Math.round(bt.kolWindows.baselineAbsTimeErrMin)} min
                    </span>
                  </div>
                </div>
              </div>

              {/* Layer 3: Graduation History Calibration */}
              <div className="rounded-2xl border border-lime/35 bg-lime/5 p-4">
                <div className="text-xs font-extrabold uppercase tracking-wider text-lime">
                  3. Graduation History Calibration
                </div>
                <div className="num mt-2 text-3xl font-extrabold text-fg">
                  {bt.crowdOdds.brierScore.toFixed(4)}
                </div>
                <div className="text-xs text-mute">
                  out-of-sample Brier score (lower is better)
                </div>
                <div className="num mt-1 text-[11px] text-mute">
                  Naive base-rate Brier: {bt.crowdOdds.naiveBrierScore.toFixed(4)} · BSS:{" "}
                  {(bt.crowdOdds.brierSkillScore * 100).toFixed(1)}%
                </div>

                <div className="mt-3 space-y-1.5 border-t border-line/60 pt-3 text-xs">
                  {bt.crowdOdds.calibrationBuckets.map((b) => (
                    <div key={b.bucket} className="flex justify-between">
                      <span className="text-mute">
                        {b.bucket} (n={b.n})
                      </span>
                      <span className="num text-fg">
                        hist {Math.round(b.predictedPct * 100)}% / real{" "}
                        <strong>{Math.round(b.actualPct * 100)}%</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Honest Methodology & Look-Ahead Leakage Caveats */}
      {bt && (
        <section className="card p-5 sm:p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-pink">
            Look-Ahead Leakage &amp; Methodological Caveats
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-mute">
            {bt.caveats.map((c, idx) => (
              <li key={idx}>{c}</li>
            ))}
          </ul>
          {bt.attestation && (
            <div className="mt-4 rounded-xl border border-lime/30 bg-lime/5 p-3 text-xs">
              <div className="font-bold text-lime">On-Chain Verifiability (Solana Devnet Memo)</div>
              <div className="num mt-1 break-all text-mute">
                SHA-256: <span className="text-fg">{bt.attestation.hashSha256}</span>
              </div>
              <a
                href={bt.attestation.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="num mt-1 inline-block text-lime hover:underline"
              >
                Tx: {bt.attestation.txSignature} ↗
              </a>
            </div>
          )}
        </section>
      )}

      {/* Individual Whale-Wall Backtest Tokens Sample */}
      {whaleRows.length > 0 && (
        <section className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-fg">
                Sample Backtested Tokens (Latest {whaleRows.length} of {bt?.sample.whaleWallTokens ?? whaleRows.length})
              </h2>
              <p className="mt-0.5 text-xs text-mute">
                Click any token to inspect its live holder-history map. Sell-volume share measures real CoinGecko pool sell trades within ±{Math.round((bt?.whaleWalls.bandPct ?? 0.05) * 100)}% of in-range historical habit clusters vs 20 random-level draws in the same realized trade price range.
              </p>
            </div>
            <CgBadge />
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-wider text-mute">
                  <th className="py-2 pr-3">Token</th>
                  <th className="py-2 pr-3">Cohort</th>
                  <th className="py-2 pr-3">Walls</th>
                  <th className="py-2 pr-3">Wall Sell Vol %</th>
                  <th className="py-2 pr-3">Random %</th>
                  <th className="py-2 pr-3">Lift</th>
                  <th className="py-2">Wall Reversed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/50">
                {whaleRows.map((row) => {
                  const m = row.metric_json as {
                    wallsCount?: number;
                    predSellShare?: number;
                    randSellShare?: number;
                    sellLift?: number;
                    touched?: boolean;
                    reversed?: boolean;
                  };
                  return (
                    <tr key={row.mint} className="hover:bg-panel2/40">
                      <td className="py-2.5 pr-3">
                        <Link
                          href={`/t/${row.mint}`}
                          className="font-bold text-fg hover:text-lime"
                        >
                          ${row.symbol || shortAddr(row.mint, 4)}
                        </Link>
                      </td>
                      <td className="py-2.5 pr-3 text-mute">{row.cohort || "–"}</td>
                      <td className="num py-2.5 pr-3 text-fg">{m.wallsCount ?? "–"}</td>
                      <td className="num py-2.5 pr-3 text-fg">
                        {m.predSellShare != null ? fmtPct(m.predSellShare, 1, false) : "–"}
                      </td>
                      <td className="num py-2.5 pr-3 text-mute">
                        {m.randSellShare != null ? fmtPct(m.randSellShare, 1, false) : "–"}
                      </td>
                      <td
                        className={`num py-2.5 pr-3 font-bold ${
                          (m.sellLift ?? 0) >= 1.1 ? "text-lime" : "text-mute"
                        }`}
                      >
                        {m.sellLift != null ? `${m.sellLift.toFixed(2)}x` : "–"}
                      </td>
                      <td className="py-2.5 text-mute">
                        {!m.touched ? "Untouched" : m.reversed ? "Yes (stalled)" : "Broke through"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
