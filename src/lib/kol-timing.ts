// KOL peak-time windows (research variant K3, passed pre-registered TEST + CONFIRM).
// Timing only: per-KOL peak *size* was worse than the pooled median on CONFIRM, so no "+X% peak" here.
import type { Candle, KolCallSignal, KolSummary } from "./types.ts";
import { KOL_MAX_MIN, kolPeakWindow, pooledHdrWidth, pooledHistogram } from "./kol-window.ts";
import { k3Confidence } from "./selective.ts";

export const SEVEN_DAYS_SEC = 7 * 24 * 3600;
export const MAX_KOL_SIGNALS = 12;

export interface KolProfileRow {
  channel: string;
  x_username: string | null;
  x_display_name: string | null;
  x_pfp_url: string | null;
  tg_title: string | null;
  tg_photo_url: string | null;
}

export interface RawShillRow {
  id: number;
  channel: string;
  ts: string;
}

export interface RawOutcomeRow {
  shill_id: number;
  price_at: number | null;
}

/** Counts per integer minute 0..1440 (as stored in wump_kv['kol_pooled_ttp_hist'].counts). */
export function toPooledCounts(counts: number[] | null | undefined): Float64Array | null {
  if (!Array.isArray(counts) || counts.length !== 1441) return null;
  const c = Float64Array.from(counts.map((x) => (Number.isFinite(Number(x)) ? Number(x) : 0)));
  return c.reduce((a, b) => a + b, 0) > 0 ? c : null;
}

/** Log-time midpoint of a window (marker only). */
export function windowMidMin(startMin: number, endMin: number): number {
  return Math.expm1((Math.log1p(startMin) + Math.log1p(endMin)) / 2);
}

/** Pooled (all-KOL) 50% window: the K3 placement with no KOL history. */
export function pooledWindow(pooled: Float64Array): { startMin: number; endMin: number } | null {
  const w = kolPeakWindow([], pooled);
  return w ? { startMin: w.startMin, endMin: Math.min(KOL_MAX_MIN, w.endMin) } : null;
}

/** Find candle close price nearest to tsSec when outcomes.price_at is missing (fresh call). */
export function lookupPriceAtTime(candles: Candle[], tsSec: number): number | null {
  if (!candles.length) return null;
  let best: Candle | null = null;
  let bestDiff = Infinity;
  for (const c of candles) {
    const diff = Math.abs(c[0] - tsSec);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = c;
    }
  }
  if (!best || bestDiff > 6 * 3600) return null;
  return best[4] > 0 ? best[4] : null;
}

export function emptyKolSummary(pooled: Float64Array | null = null, dataAsOf: string | null = null): KolSummary {
  return {
    totalCallsAllTime: 0,
    recent7dCalls: 0,
    uniqueKols7d: 0,
    uniqueKolsAllTime: 0,
    signals: [],
    headline: null,
    pooledWindow: pooled ? pooledWindow(pooled) : null,
    pooledCalls: pooled ? Math.round(pooled.reduce((a, b) => a + b, 0)) : 0,
    dataAsOf,
  };
}

export function buildKolSummary(params: {
  shills: RawShillRow[];
  profiles: Map<string, KolProfileRow>;
  ttpByChannel: Map<string, number[]>;
  pooled: Float64Array | null;
  outcomePriceByShillId: Map<number, number>;
  candles: Candle[];
  dataAsOf?: string | null;
  nowSec?: number;
}): KolSummary {
  const {
    shills,
    profiles,
    ttpByChannel,
    pooled,
    outcomePriceByShillId,
    candles,
    dataAsOf = null,
    nowSec = Math.floor(Date.now() / 1000),
  } = params;
  const base = emptyKolSummary(pooled, dataAsOf);
  if (!shills.length) return base;

  const cutoff7d = nowSec - SEVEN_DAYS_SEC;
  const sorted = [...shills].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
  const recentSet = new Set<string>();
  const allSet = new Set<string>();
  let recent7dCalls = 0;
  for (const s of sorted) {
    allSet.add(s.channel);
    if (Math.floor(Date.parse(s.ts) / 1000) >= cutoff7d) {
      recent7dCalls++;
      recentSet.add(s.channel);
    }
  }

  const signals: KolCallSignal[] = [];
  if (pooled) {
    // latest call per KOL
    const seen = new Set<string>();
    for (const s of sorted) {
      if (seen.has(s.channel)) continue;
      seen.add(s.channel);
      const shillTsSec = Math.floor(Date.parse(s.ts) / 1000);
      const hist = ttpByChannel.get(s.channel) ?? [];
      const win = kolPeakWindow(hist, pooled);
      if (!win) continue;
      const prof = profiles.get(s.channel);
      const mid = windowMidMin(win.startMin, win.endMin);
      const windowStartSec = shillTsSec + Math.round(win.startMin * 60);
      const windowEndSec = shillTsSec + Math.round(Math.min(KOL_MAX_MIN, win.endMin) * 60);
      signals.push({
        channel: s.channel,
        displayName: prof?.x_display_name || prof?.tg_title || `@${s.channel}`,
        xUsername: prof?.x_username ?? null,
        avatarUrl: prof?.x_pfp_url || prof?.tg_photo_url || null,
        shillTs: s.ts,
        shillTsSec,
        priceAtCall: outcomePriceByShillId.get(s.id) ?? lookupPriceAtTime(candles, shillTsSec),
        nHistory: win.nHistory,
        source: win.source,
        lambda: Math.round(win.lambda * 1000) / 1000,
        highConfidence: k3Confidence(hist, pooled)?.highConfidence ?? false,
        windowStartMin: Math.round(win.startMin * 10) / 10,
        windowEndMin: Math.round(Math.min(KOL_MAX_MIN, win.endMin) * 10) / 10,
        windowMidMin: Math.round(mid * 10) / 10,
        windowStartSec,
        windowMidSec: shillTsSec + Math.round(mid * 60),
        windowEndSec,
        windowStatus: nowSec < windowStartSec ? "upcoming" : nowSec <= windowEndSec ? "active" : "passed",
        recent7d: shillTsSec >= cutoff7d,
      });
      if (signals.length >= MAX_KOL_SIGNALS) break;
    }
  }

  return {
    ...base,
    totalCallsAllTime: shills.length,
    recent7dCalls,
    uniqueKols7d: recentSet.size,
    uniqueKolsAllTime: allSet.size,
    signals,
    headline: signals[0] ?? null,
  };
}

export { pooledHdrWidth, pooledHistogram };
