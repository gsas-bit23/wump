// Per-KOL peak-time window (research variant K3; passed pre-registered TEST + CONFIRM).
// Pure functions, no I/O. Port target: /workspace/wump/src/lib/kol-window.ts
//
// Model: y = log1p(time_to_peak_minutes) on [0, log1p(1440)].
//  - width w = width of the pooled HDR50 (shortest interval holding half of all resolved calls, any KOL)
//  - placement = argmax over left edges of  lambda*F_KOL(window) + (1-lambda)*F_pooled(window),  lambda = n/(n+N0)
//  - only calls whose 24h outcome is already resolved (call ts <= now - 24h) may be used as history
//  - KOLs with < 10 resolved calls get no per-KOL window (show the pooled window instead)

export const KOL_MAX_MIN = 1440;
export const KOL_MIN_HISTORY = 10;
export const KOL_N0 = 20; // frozen on DEV (FREEZE.json)
const TOL = 1e-12;

const ylog = (min: number) => Math.log1p(Math.max(0, Math.min(KOL_MAX_MIN, min)));

/** Histogram of integer minutes 0..1440 for the pooled population (resolved calls only). */
export function pooledHistogram(ttpMinutes: number[]): Float64Array {
  const c = new Float64Array(KOL_MAX_MIN + 1);
  for (const t of ttpMinutes) c[Math.max(0, Math.min(KOL_MAX_MIN, Math.round(t)))]++;
  return c;
}

function prefixOf(c: Float64Array): Float64Array {
  const p = new Float64Array(c.length + 1);
  for (let i = 0; i < c.length; i++) p[i + 1] = p[i] + c[i];
  return p;
}

function countIn(pre: Float64Array, lo: number, hi: number): number {
  const a = Math.max(0, Math.ceil(Math.expm1(lo) - 1e-9));
  const b = Math.min(KOL_MAX_MIN, Math.floor(Math.expm1(hi) + 1e-9));
  return b < a ? 0 : pre[b + 1] - pre[a];
}

/** Shortest log1p-interval width containing ceil(N/2) pooled calls. */
export function pooledHdrWidth(counts: Float64Array): number {
  const pre = prefixOf(counts);
  const n = pre[counts.length];
  const need = Math.ceil(n / 2);
  let best = Infinity;
  let j = 0;
  for (let i = 0; i <= KOL_MAX_MIN; i++) {
    if (counts[i] === 0) continue;
    if (j < i) j = i;
    while (j <= KOL_MAX_MIN && pre[j + 1] - pre[i] < need) j++;
    if (j > KOL_MAX_MIN) break;
    best = Math.min(best, Math.log1p(j) - Math.log1p(i));
  }
  return best;
}

function lb(a: number[], x: number) { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m] < x) l = m + 1; else h = m; } return l; }
function ub(a: number[], x: number) { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m] <= x) l = m + 1; else h = m; } return l; }

export interface KolPeakWindow {
  startMin: number; // minutes after the call
  endMin: number;
  source: "kol" | "pooled";
  nHistory: number;
  lambda: number;
}

/**
 * @param kolTtpMinutes  time_to_peak_min of THIS KOL's resolved past calls (call ts <= now - 24h)
 * @param pooledCounts   pooledHistogram() over all resolved calls (all KOLs)
 */
export function kolPeakWindow(kolTtpMinutes: number[], pooledCounts: Float64Array, n0 = KOL_N0): KolPeakWindow | null {
  const pre = prefixOf(pooledCounts);
  const N = pre[pooledCounts.length];
  if (!(N > 0)) return null;
  const w = pooledHdrWidth(pooledCounts);
  const support: number[] = [];
  for (let i = 0; i <= KOL_MAX_MIN; i++) if (pooledCounts[i] > 0) support.push(Math.log1p(i));
  const hs = kolTtpMinutes.map(ylog).sort((a, b) => a - b);
  const n = hs.length;
  const usable = n >= KOL_MIN_HISTORY;
  const lam = usable ? n / (n + n0) : 0;
  const cands = usable ? [...new Set([...hs, ...support])] : support;
  let best = -1, bl = 0;
  for (const l of cands) {
    const lo = l, hi = l + w;
    const fk = usable ? (ub(hs, hi + TOL) - lb(hs, lo - TOL)) / n : 0;
    const s = lam * fk + (1 - lam) * (countIn(pre, lo, hi) / N);
    if (s > best + TOL) { best = s; bl = l; }
  }
  return { startMin: Math.expm1(bl), endMin: Math.expm1(bl + w), source: usable ? "kol" : "pooled", nHistory: n, lambda: lam };
}

/** Hit test used by the backtest (closed interval in log1p space). */
export function windowHit(win: KolPeakWindow, ttpMin: number): boolean {
  const y = ylog(ttpMin);
  return y >= Math.log1p(win.startMin) - TOL && y <= Math.log1p(win.endMin) + TOL;
}
