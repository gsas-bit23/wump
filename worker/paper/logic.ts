// Pure logic of the live paper-trading forward test (no I/O): building predictions and resolving them.
// Models are imported from the shipped app (frozen research ports); labels from verbatim copies of
// HitShit outcome-core.mjs (K3) and POD study.ts (C2).
import { KOL_MAX_MIN, kolPeakWindow, pooledHdrWidth, windowHit, type KolPeakWindow } from "../../src/lib/kol-window.ts";
import { CROWD_BASE_RATE, crowdHeldProbability, type CrowdFeatures } from "../../src/lib/crowd-model.ts";
import { holdBucket } from "../../src/lib/crowd.ts";
import { c2HighConfidence, k3Confidence } from "../../src/lib/selective.ts";
import { computeOutcome, pickPool, type Candle, type PoolRef } from "./outcome-core.mjs";
import { entryPrice, priceAt, verdictHeld } from "./pod-label.ts";

export const K3_VERSION = "k3-v1 (n0=20, min_hist=10, pooled HDR50 width)";
export const K3_RESOLVE_DELAY_S = 24 * 3600 + 20 * 60; // 24h horizon + last 15-min candle + buffer
export const C2_RESOLVE_DELAY_S = 3600 + 5 * 60; // 1h horizon + candle availability buffer (POD uses +2 min)
export const K3_OHLCV_LIMIT = 200; // HitShit poll-telegram: minute, aggregate=15, limit=200
export const K3_IV = 900;

const ylog = (m: number) => Math.log1p(Math.max(0, Math.min(KOL_MAX_MIN, m)));

function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
const r6 = (x: number | null) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1e6) / 1e6);

function coverage(sortedLogs: number[], startMin: number, endMin: number): number | null {
  if (!sortedLogs.length) return null;
  const lo = Math.log1p(startMin) - 1e-12, hi = Math.log1p(endMin) + 1e-12;
  return sortedLogs.filter((y) => y >= lo && y <= hi).length / sortedLogs.length;
}

function pooledCoverage(pooled: Float64Array, startMin: number, endMin: number): number {
  let n = 0, tot = 0;
  for (let i = 0; i < pooled.length; i++) {
    tot += pooled[i];
    const y = Math.log1p(i);
    if (y >= Math.log1p(startMin) - 1e-12 && y <= Math.log1p(endMin) + 1e-12) n += pooled[i];
  }
  return tot > 0 ? n / tot : 0;
}

export interface KolHistoryRow { tsSec: number; ttp: number }

/**
 * Rolling (out-of-sample-in-time) K3 hit rate of this KOL's own last `maxN` resolved calls: each past call j is scored
 * with the window built from the calls resolved before it (ts <= t_j - 24h). Uses the CURRENT pooled histogram for the
 * past windows (the historical pooled snapshot is not stored) - an approximation, flagged in the features.
 */
export function rollingKolHit(history: KolHistoryRow[], pooled: Float64Array, maxN = 50) {
  let n = 0, hits = 0, baseHits = 0;
  const base = kolPeakWindow([], pooled);
  const start = Math.max(0, history.length - maxN);
  for (let j = start; j < history.length; j++) {
    const tj = history[j].tsSec;
    const prior = history.filter((h, i) => i < j && h.tsSec <= tj - 86400).map((h) => h.ttp);
    if (prior.length < 10) continue;
    const w = kolPeakWindow(prior, pooled);
    if (!w || !base) continue;
    n++;
    if (windowHit(w, history[j].ttp)) hits++;
    if (windowHit(base, history[j].ttp)) baseHits++;
  }
  return { n, hit: n ? hits / n : null, baseHit: n ? baseHits / n : null };
}

export interface K3PredictionInput {
  shillId: number;
  channel: string;
  mint: string;
  symbol: string | null;
  callTsSec: number;
  seenAt: string | null;
  history: KolHistoryRow[]; // resolved calls of this KOL (ts <= now - 24h), ordered by ts
  pooled: Float64Array;
  pooledMeta: { nCalls: number | null; asOf: string | null };
  nowSec: number;
}

export interface Meta { modelVersion: string; gitCommit: string; defHash: string }

const iso = (sec: number) => new Date(Math.round(sec * 1000)).toISOString();

export function buildK3Prediction(inp: K3PredictionInput, meta: Meta): Record<string, unknown> | null {
  const ttps = inp.history.map((h) => h.ttp);
  const win: KolPeakWindow | null = kolPeakWindow(ttps, inp.pooled);
  const base = kolPeakWindow([], inp.pooled); // naive baseline: pooled-population window of the same width
  if (!win || !base) return null;
  const logs = ttps.map(ylog).sort((a, b) => a - b);
  const q = (p: number) => r6(quantile(logs, p));
  const med = quantile(logs, 0.5);
  const mad = med == null ? null : quantile(logs.map((y) => Math.abs(y - med)).sort((a, b) => a - b), 0.5);
  const mean = logs.length ? logs.reduce((a, b) => a + b, 0) / logs.length : null;
  const sd = logs.length >= 2 && mean != null ? Math.sqrt(logs.reduce((a, y) => a + (y - mean) ** 2, 0) / (logs.length - 1)) : null;
  const iqr = logs.length ? (quantile(logs, 0.75)! - quantile(logs, 0.25)!) : null;
  const roll = rollingKolHit(inp.history, inp.pooled);
  const hc = k3Confidence(ttps, inp.pooled); // frozen selective rule inputs (exact, unrounded)
  const t = inp.callTsSec;
  return {
    kind: "k3",
    event_id: `shill:${inp.shillId}`,
    mint: inp.mint,
    symbol: inp.symbol,
    channel: inp.channel,
    event_ts: iso(t),
    seen_at: inp.seenAt,
    resolve_after: iso(t + K3_RESOLVE_DELAY_S),
    win_start: iso(t + win.startMin * 60),
    win_end: iso(t + Math.min(KOL_MAX_MIN, win.endMin) * 60),
    win_start_min: win.startMin,
    win_end_min: win.endMin,
    base_start: iso(t + base.startMin * 60),
    base_end: iso(t + Math.min(KOL_MAX_MIN, base.endMin) * 60),
    base_start_min: base.startMin,
    base_end_min: base.endMin,
    k3_source: win.source,
    n_history: win.nHistory,
    lambda: win.lambda,
    width_log: pooledHdrWidth(inp.pooled),
    features: {
      hist_ttp: ttps, // this KOL's resolved time_to_peak (min), ordered by call time
      hist_ts: inp.history.map((h) => Math.round(h.tsSec / 60)), // call times (unix minutes), same order
      q10_log: q(0.1), q25_log: q(0.25), q50_log: q(0.5), q75_log: q(0.75), q90_log: q(0.9),
      iqr_log: r6(iqr), mad_log: r6(mad), sd_log: r6(sd), mean_log: r6(mean),
      kol_cov_win: r6(coverage(logs, win.startMin, win.endMin)),
      kol_cov_base: r6(coverage(logs, base.startMin, base.endMin)),
      pooled_cov_win: r6(pooledCoverage(inp.pooled, win.startMin, win.endMin)),
      pooled_cov_base: r6(pooledCoverage(inp.pooled, base.startMin, base.endMin)),
      rolling_n: roll.n, rolling_hit: r6(roll.hit), rolling_base_hit: r6(roll.baseHit), rolling_pooled: "current",
      k3_score: hc?.score ?? null, k3_kol_share: hc?.kolShare ?? null, k3_pooled_share: hc?.pooledShare ?? null,
      k3_high_conf: hc?.highConfidence ?? false,
      pooled_n: inp.pooledMeta.nCalls, pooled_asof: inp.pooledMeta.asOf,
      lag_s: Math.max(0, inp.nowSec - t),
    },
    model_version: meta.modelVersion,
    git_commit: meta.gitCommit,
    def_hash: meta.defHash,
  };
}

export interface C2PredictionInput {
  mint: string;
  symbol: string | null;
  graduatedAt: string;
  seenAt: string | null;
  features: CrowdFeatures;
  inputs: Record<string, unknown>;
  nowSec: number;
}

export function buildC2Prediction(inp: C2PredictionInput, meta: Meta): Record<string, unknown> {
  const prob = crowdHeldProbability(inp.features);
  const g = Date.parse(inp.graduatedAt) / 1000;
  return {
    kind: "c2",
    event_id: `grad:${inp.mint}`,
    mint: inp.mint,
    symbol: inp.symbol,
    event_ts: inp.graduatedAt,
    seen_at: inp.seenAt,
    resolve_after: iso(g + C2_RESOLVE_DELAY_S),
    prob,
    bucket: holdBucket(prob),
    base_rate: CROWD_BASE_RATE,
    features: { ...inp.features, ...inp.inputs, c2_high_conf: c2HighConfidence(prob), lag_s: Math.max(0, Math.round(inp.nowSec - g)) },
    model_version: meta.modelVersion,
    git_commit: meta.gitCommit,
    def_hash: meta.defHash,
  };
}

// ------------------------------------------------------------------------------------------------ resolution

export interface K3Pred { id: number; mint: string; event_ts: string; win_start_min: number; win_end_min: number; base_start_min: number; base_end_min: number }

/** Resolve one K3 prediction from 15-minute candles exactly like HitShit poll-telegram (computeOutcome(candles, t, 900)). */
export function resolveK3(p: K3Pred, candles: Candle[], nowSec: number, src: Record<string, unknown>): Record<string, unknown> | null {
  const t = Math.floor(Date.parse(p.event_ts) / 1000);
  const o = computeOutcome(candles, t, K3_IV, nowSec);
  if (o.status === "pending") return null;
  if (o.status !== "ok") return { prediction_id: p.id, status: o.status, source: src };
  const ttp = o.time_to_peak_min as number;
  const win: KolPeakWindow = { startMin: p.win_start_min, endMin: p.win_end_min, source: "kol", nHistory: 0, lambda: 0 };
  const base: KolPeakWindow = { startMin: p.base_start_min, endMin: p.base_end_min, source: "pooled", nHistory: 0, lambda: 0 };
  const hit = windowHit(win, ttp);
  return {
    prediction_id: p.id,
    status: "ok",
    label: hit,
    correct: hit,
    baseline_correct: windowHit(base, ttp),
    ttp_min: ttp,
    peak_at: iso(t + ttp * 60),
    peak_ret: o.peak_ret ?? null,
    price_at: o.price_at ?? null,
    source: src,
  };
}

/** Pool used by HitShit for a call at tSec (highest-liquidity pool created before T+1h). */
export const pickK3Pool = (pools: PoolRef[], tSec: number) => pickPool(pools, tSec);

/**
 * Which calls (sorted by t asc) a 15-min OHLCV page fetched with before_timestamp=B covers so that computeOutcome gives
 * the same result as HitShit's own per-call fetch (before = t + 24h + 900): the page must include the last candle of
 * the 24h window and the entry candle (or be the complete history).
 */
export function k3Covered(callTs: number[], candles: Candle[], before: number): boolean[] {
  const full = candles.length < K3_OHLCV_LIMIT;
  const oldest = candles.length ? Math.min(...candles.map((c) => c[0])) : Infinity;
  return callTs.map((t) => t + 86400 + K3_IV <= before && (full || oldest <= t - K3_IV));
}

/** before_timestamp that covers the earliest pending call and as many later ones as one 200-candle page allows. */
export function k3Before(earliestT: number, nowSec: number): number {
  return Math.min(nowSec, earliestT + K3_OHLCV_LIMIT * K3_IV - 2 * K3_IV);
}

export interface C2Pred { id: number; event_ts: string; prob: number; base_rate: number }

/** Resolve a C2 prediction from 1-minute candles exactly like POD stage 1. Returns null if p0/p1h unavailable. */
export function resolveC2(p: C2Pred, candles: Candle[], src: Record<string, unknown>): Record<string, unknown> | null {
  const g = Math.floor(Date.parse(p.event_ts) / 1000);
  const sorted = [...candles].sort((a, b) => a[0] - b[0]);
  const p0 = entryPrice(sorted, g);
  if (!p0) return null;
  const p1h = priceAt(sorted, g + 3600, 60);
  const ret = p1h != null ? p1h / p0 - 1 : null;
  const held = verdictHeld(ret);
  if (held == null) return null;
  const y = held ? 1 : 0;
  return {
    prediction_id: p.id,
    status: "ok",
    label: held,
    correct: (p.prob >= 0.5) === held,
    baseline_correct: (p.base_rate >= 0.5) === held,
    p0,
    p1h,
    ret_1h: Math.round((ret as number) * 10000) / 10000,
    brier_model: (p.prob - y) ** 2,
    brier_base: (p.base_rate - y) ** 2,
    source: src,
  };
}

/** Deterministic pre-declared sampling (k = 1 keeps every event). */
export function sampleKeep(mint: string, k: number, hashHex: (s: string) => string): boolean {
  if (!(k > 1)) return true;
  return parseInt(hashHex(mint).slice(0, 8), 16) % k === 0;
}
