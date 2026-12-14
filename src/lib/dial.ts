// "Dump Dial" geometry: a 270° log-time dial from the moment of the call (0) to 24 h after it.
// Pure helpers (no DOM) so they can be unit-tested and shared by the landing story and token pages.

export const DIAL_MAX_MIN = 1440;
/** Canvas/SVG angle (degrees, 0 = +x, clockwise) where minute 0 sits: bottom-left. */
export const DIAL_START_DEG = 135;
export const DIAL_SWEEP_DEG = 270;

const LMAX = Math.log1p(DIAL_MAX_MIN);

export function clampMin(min: number): number {
  if (!Number.isFinite(min)) return 0;
  return Math.max(0, Math.min(DIAL_MAX_MIN, min));
}

/** 0..1 position of a minute offset on the log-time dial. */
export function minToFrac(min: number): number {
  return Math.log1p(clampMin(min)) / LMAX;
}

export function fracToMin(frac: number): number {
  const f = Math.max(0, Math.min(1, frac));
  return Math.expm1(f * LMAX);
}

/** Angle in radians (canvas convention) for a dial fraction. */
export function fracToRad(frac: number): number {
  return ((DIAL_START_DEG + DIAL_SWEEP_DEG * Math.max(0, Math.min(1, frac))) * Math.PI) / 180;
}

export function minToRad(min: number): number {
  return fracToRad(minToFrac(min));
}

export const DIAL_MAJOR_TICKS: { min: number; label: string }[] = [
  { min: 0, label: "0" },
  { min: 5, label: "5m" },
  { min: 30, label: "30m" },
  { min: 120, label: "2h" },
  { min: 480, label: "8h" },
  { min: 1440, label: "24h" },
];

export const DIAL_MINOR_TICKS = [1, 2, 3, 10, 15, 20, 45, 60, 90, 180, 240, 360, 600, 720, 960, 1200];

/** "+0m", "+42m", "+2h05m", "+24h". */
export function fmtDialTime(min: number): string {
  const m = Math.round(clampMin(min));
  if (m < 60) return `+${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `+${h}h${String(r).padStart(2, "0")}m` : `+${h}h`;
}

/**
 * Re-bins per-minute counts (index = minutes 0..1440, as stored in wump_kv['kol_pooled_ttp_hist'])
 * into `nBins` equal-width bins on the log-time dial. Bin i covers dial fractions [i/n, (i+1)/n).
 */
export function logBinCounts(counts: readonly number[], nBins: number): number[] {
  const out = new Array<number>(nBins).fill(0);
  for (let m = 0; m < counts.length && m <= DIAL_MAX_MIN; m++) {
    const c = Number(counts[m]);
    if (!Number.isFinite(c) || c <= 0) continue;
    const b = Math.min(nBins - 1, Math.floor(minToFrac(m) * nBins));
    out[b] += c;
  }
  return out;
}

export interface DialDot {
  /** dial fraction 0..1 */
  f: number;
  /** radial position 0..1 inside the dot band */
  r: number;
  /** reveal order 0..1 (by time, so dots "fill" the dial clockwise) */
  o: number;
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One dot per `perDot` calls in each log bin (rounded), jittered inside the bin. */
export function dotsFromBins(bins: readonly number[], perDot: number, seed = 7): DialDot[] {
  const rand = rng(seed);
  const n = bins.length;
  const dots: DialDot[] = [];
  for (let i = 0; i < n; i++) {
    const k = Math.round(bins[i] / perDot);
    for (let j = 0; j < k; j++) {
      const f = (i + rand()) / n;
      dots.push({ f, r: rand(), o: 0 });
    }
  }
  dots.sort((a, b) => a.f - b.f);
  const total = dots.length || 1;
  dots.forEach((d, i) => (d.o = i / total));
  return dots;
}
