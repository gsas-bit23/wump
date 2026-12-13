// Copied verbatim from /workspace/wump-research/port/selective.ts (SELECTIVE-HANDOVER, research commit 6ca28b6; rule frozen 899bd74).
// High-confidence (selective) rules — frozen in SELECTIVE-FREEZE.json (research commit 899bd74), passed TEST + CONFIRM.
// Pure functions, no I/O. Port target: /workspace/wump/src/lib/selective.ts
//
// K3-HC: a KOL call is "high confidence" iff the K3 objective at the chosen window
//        s = lambda * F_kol(window) + (1 - lambda) * F_pooled(window) >= 0.62, with lambda = n/(n+20), n >= 10.
//        F_kol    = share of THIS KOL's resolved calls (call ts <= now - 24h) whose log1p(ttp) lies in the window
//        F_pooled = share of ALL resolved calls (pooled integer-minute histogram) in the window
//        s is the model's own predicted probability that the window catches the 24 h peak.
// C2-HC: a graduation is a confident "will hold" call iff the frozen C2 probability p >= 0.50.

export const K3_HC_THRESHOLD = 0.62;
export const C2_HC_THRESHOLD = 0.5;
const K3_N0 = 20;
const K3_MIN_HISTORY = 10;
const MAX_MIN = 1440;
const TOL = 1e-12;

const ylog = (min: number) => Math.log1p(Math.max(0, Math.min(MAX_MIN, min)));
function prefixOf(c: Float64Array): Float64Array {
  const p = new Float64Array(c.length + 1);
  for (let i = 0; i < c.length; i++) p[i + 1] = p[i] + c[i];
  return p;
}
function countIn(pre: Float64Array, lo: number, hi: number): number {
  const a = Math.max(0, Math.ceil(Math.expm1(lo) - 1e-9));
  const b = Math.min(MAX_MIN, Math.floor(Math.expm1(hi) + 1e-9));
  return b < a ? 0 : pre[b + 1] - pre[a];
}
function hdrWidth(counts: Float64Array, pre: Float64Array): number {
  const need = Math.ceil(pre[counts.length] / 2);
  let best = Infinity;
  let j = 0;
  for (let i = 0; i <= MAX_MIN; i++) {
    if (counts[i] === 0) continue;
    if (j < i) j = i;
    while (j <= MAX_MIN && pre[j + 1] - pre[i] < need) j++;
    if (j > MAX_MIN) break;
    best = Math.min(best, Math.log1p(j) - Math.log1p(i));
  }
  return best;
}
function lb(a: number[], x: number) { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m] < x) l = m + 1; else h = m; } return l; }
function ub(a: number[], x: number) { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m] <= x) l = m + 1; else h = m; } return l; }

export interface K3Confidence {
  score: number | null;     // K3 objective at the chosen window; null if the KOL has < 10 resolved calls
  kolShare: number | null;  // F_kol(window)
  pooledShare: number;      // F_pooled(window)
  lambda: number;
  nHistory: number;
  highConfidence: boolean;
}

/**
 * Same inputs as kolPeakWindow (kol-window.ts); recomputes the identical K3 window and returns its objective value.
 * @param kolTtpMinutes time_to_peak_min of THIS KOL's resolved past calls (call ts <= now - 24h)
 * @param pooledCounts  pooledHistogram() over all resolved calls (all KOLs)
 */
export function k3Confidence(kolTtpMinutes: number[], pooledCounts: Float64Array): K3Confidence | null {
  const pre = prefixOf(pooledCounts);
  const N = pre[pooledCounts.length];
  if (!(N > 0)) return null;
  const w = hdrWidth(pooledCounts, pre);
  const support: number[] = [];
  for (let i = 0; i <= MAX_MIN; i++) if (pooledCounts[i] > 0) support.push(Math.log1p(i));
  const hs = kolTtpMinutes.map(ylog).sort((a, b) => a - b);
  const n = hs.length;
  const usable = n >= K3_MIN_HISTORY;
  const lam = usable ? n / (n + K3_N0) : 0;
  const cands = usable ? [...new Set([...hs, ...support])] : support;
  let best = -1, bk = 0, bp = 0;
  for (const l of cands) {
    const lo = l, hi = l + w;
    const fk = usable ? (ub(hs, hi + TOL) - lb(hs, lo - TOL)) / n : 0;
    const fp = countIn(pre, lo, hi) / N;
    const s = lam * fk + (1 - lam) * fp;
    if (s > best + TOL) { best = s; bk = fk; bp = fp; }
  }
  return {
    score: usable ? best : null,
    kolShare: usable ? bk : null,
    pooledShare: bp,
    lambda: lam,
    nHistory: n,
    highConfidence: usable && best >= K3_HC_THRESHOLD - TOL,
  };
}

/** Same rule from stored features (e.g. a logger row): score = lambda*kolShare + (1-lambda)*pooledShare. */
export function k3HighConfidenceFromFeatures(f: { nHistory: number; kolShare: number; pooledShare: number }): boolean {
  if (!(f.nHistory >= K3_MIN_HISTORY)) return false;
  const lam = f.nHistory / (f.nHistory + K3_N0);
  return lam * f.kolShare + (1 - lam) * f.pooledShare >= K3_HC_THRESHOLD - TOL;
}

/** Same rule from a stored score (the K3 objective value). */
export function k3HighConfidenceFromScore(score: number | null | undefined, nHistory: number): boolean {
  return nHistory >= K3_MIN_HISTORY && typeof score === "number" && score >= K3_HC_THRESHOLD - TOL;
}

/** C2: confident "will hold" call. Correct iff the price 1 h after graduation > graduation price. */
export function c2HighConfidence(p: number | null | undefined): boolean {
  return typeof p === "number" && Number.isFinite(p) && p >= C2_HC_THRESHOLD - TOL;
}
