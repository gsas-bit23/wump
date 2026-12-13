import type { Candle, KolCallSignal, KolSummary } from "./types";

export const KOL_SHRINKAGE_N = 10;
export const SEVEN_DAYS_SEC = 7 * 24 * 3600;

export interface RawKolTimingRow {
  channel: string;
  x_username: string | null;
  x_display_name: string | null;
  x_pfp_url: string | null;
  tg_title: string | null;
  tg_photo_url: string | null;
  scored: number;
  med_time_to_peak_min: number | null;
  p25_time_to_peak_min: number | null;
  p75_time_to_peak_min: number | null;
  med_peak_ret: number | null;
  med_ret_24h: number | null;
}

export interface KolPriorRow {
  scored: number;
  med_time_to_peak_min: number;
  p25_time_to_peak_min: number;
  p75_time_to_peak_min: number;
  med_peak_ret: number;
  med_ret_24h: number;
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

export const DEFAULT_KOL_PRIOR: KolPriorRow = {
  scored: 19078,
  med_time_to_peak_min: 45,
  p25_time_to_peak_min: 9,
  p75_time_to_peak_min: 327,
  med_peak_ret: 0.3683,
  med_ret_24h: -0.4506,
};

function shrink(val: number | null | undefined, prior: number, n: number): number {
  if (val == null || !Number.isFinite(Number(val)) || n <= 0) return prior;
  const w = Math.min(1, n / KOL_SHRINKAGE_N);
  return w * Number(val) + (1 - w) * prior;
}

/** Find candle close price nearest to shillTsSec when outcomes.price_at is missing (fresh call). */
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
  // Only accept if within 6 hours of the call
  if (!best || bestDiff > 6 * 3600) return null;
  return best[4] > 0 ? best[4] : null;
}

export function buildKolSummary(
  shills: RawShillRow[],
  timingByChannel: Map<string, RawKolTimingRow>,
  outcomePriceByShillId: Map<number, number>,
  candles: Candle[],
  prior: KolPriorRow = DEFAULT_KOL_PRIOR,
  nowSec = Math.floor(Date.now() / 1000),
): KolSummary {
  if (!shills.length) {
    return {
      totalCallsAllTime: 0,
      recent7dCalls: 0,
      uniqueKols7d: 0,
      uniqueKolsAllTime: 0,
      signals: [],
      headlineMin: null,
      headlinePeakRet: null,
      headlineRet24h: null,
      priorUsed: false,
    };
  }

  const cutoff7d = nowSec - SEVEN_DAYS_SEC;
  const sorted = [...shills].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));

  const recentSet = new Set<string>();
  const allSet = new Set<string>();
  let recent7dCalls = 0;

  for (const s of sorted) {
    const tSec = Math.floor(Date.parse(s.ts) / 1000);
    allSet.add(s.channel);
    if (tSec >= cutoff7d) {
      recent7dCalls++;
      recentSet.add(s.channel);
    }
  }

  // Dedupe to latest shill per KOL channel (up to 12 KOLs shown on chart/cards)
  const seenChannel = new Set<string>();
  const signals: KolCallSignal[] = [];

  for (const s of sorted) {
    if (seenChannel.has(s.channel)) continue;
    seenChannel.add(s.channel);

    const shillTsSec = Math.floor(Date.parse(s.ts) / 1000);
    const recent7d = shillTsSec >= cutoff7d;
    const timing = timingByChannel.get(s.channel);
    const scored = Number(timing?.scored ?? 0);
    const usedPrior = scored < KOL_SHRINKAGE_N;

    const medMin = Math.max(1, Math.round(shrink(timing?.med_time_to_peak_min, prior.med_time_to_peak_min, scored)));
    const p25Min = Math.max(0, Math.round(shrink(timing?.p25_time_to_peak_min, prior.p25_time_to_peak_min, scored)));
    const p75Min = Math.max(
      medMin + 5,
      Math.round(shrink(timing?.p75_time_to_peak_min, prior.p75_time_to_peak_min, scored)),
    );
    const medPeakRet = shrink(timing?.med_peak_ret, prior.med_peak_ret, scored);
    const medRet24h = shrink(timing?.med_ret_24h, prior.med_ret_24h, scored);

    const priceAtCall =
      outcomePriceByShillId.get(s.id) ?? lookupPriceAtTime(candles, shillTsSec);
    const projectedPeakPriceUsd =
      priceAtCall != null && priceAtCall > 0
        ? priceAtCall * (1 + Math.max(0.05, medPeakRet))
        : null;

    const windowStartSec = shillTsSec + p25Min * 60;
    const windowPeakSec = shillTsSec + medMin * 60;
    const windowEndSec = shillTsSec + p75Min * 60;
    const windowStatus: KolCallSignal["windowStatus"] =
      nowSec < windowStartSec ? "upcoming" : nowSec <= windowEndSec ? "active" : "passed";

    signals.push({
      channel: s.channel,
      displayName: timing?.x_display_name || timing?.tg_title || `@${s.channel}`,
      xUsername: timing?.x_username ?? null,
      avatarUrl: timing?.x_pfp_url || timing?.tg_photo_url || null,
      shillTs: s.ts,
      shillTsSec,
      priceAtCall,
      scored,
      usedPrior,
      medTimeToPeakMin: medMin,
      p25TimeToPeakMin: p25Min,
      p75TimeToPeakMin: p75Min,
      medPeakRet: Math.round(medPeakRet * 1000) / 1000,
      medRet24h: Math.round(medRet24h * 1000) / 1000,
      windowStartSec,
      windowPeakSec,
      windowEndSec,
      projectedPeakPriceUsd,
      windowStatus,
      recent7d,
    });

    if (signals.length >= 12) break;
  }

  // Compute headline across recent 7d signals (or all signals if none in 7d)
  const pool = signals.filter((s) => s.recent7d);
  const activePool = pool.length ? pool : signals;

  const wSum = activePool.reduce((acc, s) => acc + Math.max(1, Math.min(s.scored, 50)), 0);
  const headlineMin =
    activePool.reduce((acc, s) => acc + s.medTimeToPeakMin * Math.max(1, Math.min(s.scored, 50)), 0) /
    Math.max(1, wSum);
  const headlinePeakRet =
    activePool.reduce((acc, s) => acc + s.medPeakRet * Math.max(1, Math.min(s.scored, 50)), 0) /
    Math.max(1, wSum);
  const headlineRet24h =
    activePool.reduce((acc, s) => acc + s.medRet24h * Math.max(1, Math.min(s.scored, 50)), 0) /
    Math.max(1, wSum);

  return {
    totalCallsAllTime: shills.length,
    recent7dCalls,
    uniqueKols7d: recentSet.size,
    uniqueKolsAllTime: allSet.size,
    signals,
    headlineMin: Math.round(headlineMin),
    headlinePeakRet: Math.round(headlinePeakRet * 1000) / 1000,
    headlineRet24h: Math.round(headlineRet24h * 1000) / 1000,
    priorUsed: activePool.some((s) => s.usedPrior),
  };
}
