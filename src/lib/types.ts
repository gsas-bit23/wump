export type Candle = [number, number, number, number, number, number]; // [tsSec, o, h, l, c, v]

export interface TokenMeta {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  totalSupply: number | null;
  poolAddress: string | null;
  poolDex: string | null;
  poolCreatedAt: string | null;
  graduatedAt: string | null;
  isPumpfun: boolean;
}

export interface KolCallSignal {
  channel: string;
  displayName: string;
  xUsername: string | null;
  avatarUrl: string | null;
  shillTs: string; // ISO
  shillTsSec: number;
  priceAtCall: number | null; // descriptive (price at the time of the call), never a target
  /** Resolved past calls of this KOL (call ts <= now - 24h) used for the K3 window. */
  nHistory: number;
  /** "kol" = shrunk per-KOL window (n >= 10); "pooled" = all-KOL window (too few calls). */
  source: "kol" | "pooled";
  lambda: number;
  /** Pre-registered high-confidence rule K3-HC (selective.ts): K3 objective >= 0.62 with >= 10 resolved calls. */
  highConfidence?: boolean;
  windowStartMin: number;
  windowEndMin: number;
  windowMidMin: number; // log-time midpoint, marker only
  windowStartSec: number;
  windowMidSec: number;
  windowEndSec: number;
  windowStatus: "upcoming" | "active" | "passed";
  recent7d: boolean;
}

export interface KolSummary {
  totalCallsAllTime: number;
  recent7dCalls: number;
  uniqueKols7d: number;
  uniqueKolsAllTime: number;
  signals: KolCallSignal[];
  /** Latest call (most relevant) — drives the hero line and the verdict. */
  headline: KolCallSignal | null;
  /** All-KOL 50% window (same width as every K3 window), for context. */
  pooledWindow: { startMin: number; endMin: number } | null;
  pooledCalls: number;
  dataAsOf: string | null;
}

export type HoldBucket = "low" | "medium" | "high";

/** Crowd C2: odds the graduate held its graduation price 1 h later, judged at graduation. */
export interface CrowdHold {
  status: "ok" | "no_data" | "not_applicable";
  reason: string | null;
  bucket: HoldBucket | null;
  graduatedAt: string | null;
  minutesSinceGraduation: number | null;
  /** true once more than 1 h has passed since graduation: show as "at graduation the model said…". */
  outcomeWindowPassed: boolean;
  /** Pre-registered high-confidence rule C2-HC (selective.ts): hold probability >= 0.50 (not the HIGH bucket). */
  highConfidence?: boolean;
  modelVersion: string | null;
  cached: boolean;
}

export interface TokenReport {
  schemaVersion: number;
  mint: string;
  computedAt: string;
  expiresAt: string;
  cached: boolean;
  token: TokenMeta;
  verdict: string;
  verdictParts: {
    kol: string | null;
    crowd: string | null;
  };
  kols: KolSummary;
  crowd: CrowdHold;
  candles: {
    timeframe: "minute" | "hour" | "day";
    aggregate: number;
    poolAddress: string | null;
    bars: Candle[];
  };
  meta: {
    creditsUsed: number;
    heliusCalls: number;
    computeMs: number;
    degradedReason: string | null;
  };
}
