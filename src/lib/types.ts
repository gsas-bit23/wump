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

export interface WalletHabit {
  wallet: string;
  totalTokens: number;
  nEvaluated: number;
  nClosed: number;
  nWins: number;
  medExitMult: number | null; // median across all closed non-stable trades
  tpMedMult: number | null; // raw median profitable take-profit multiple (mult >= 1.05)
  tpP25: number | null;
  tpP75: number | null;
  effectiveMult: number; // Empirical-Bayes shrunk multiple used for projection
  usedPrior: boolean;
  winRate: number | null;
  ridesToZeroRate: number | null;
  cached?: boolean;
}

export interface WhaleProjection {
  rank: number;
  wallet: string;
  label: string | null;
  source: "top_holders" | "top_traders";
  balance: number;
  supplyPct: number; // e.g., 3.6 = 3.6%
  valueUsd: number;
  avgBuyPriceUsd: number;
  unrealizedPnlPct: number | null;
  habit: WalletHabit;
  projectedSellPriceUsd: number;
  pctFromCurrent: number; // e.g., 0.38 = +38%, -0.15 = -15% (already in sell zone)
  inSellZone: boolean;
}

export interface SellWall {
  id: string;
  lowPriceUsd: number;
  highPriceUsd: number;
  centerPriceUsd: number;
  pctFromCurrent: number; // (center / current - 1)
  inSellZone: boolean;
  supplyPct: number;
  valueUsd: number;
  liquidityRatio: number | null; // valueUsd / pool liquidityUsd
  whaleCount: number;
  weightedHabitMult: number;
  wallets: string[];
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
  modelVersion: string | null;
  cached: boolean;
}

/** Descriptive facts about today's top holders (no prediction). */
export interface HolderHistory {
  profiled: number;
  underwaterCount: number;
  underwaterSupplyPct: number; // of supply, sum over underwater profiled holders
  profiledSupplyPct: number;
  medianCostBasisUsd: number | null;
  medianCostVsPrice: number | null; // price / median cost basis - 1
  medianPastExitMult: number | null; // median over holders with >= 3 closed past tokens
  holdersWithExitHistory: number;
}

export interface SellMap {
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
    whale: string | null;
  };
  whales: {
    totalScanned: number;
    filteredOut: number;
    filteredReasons: {
      noAvgBuy: number;
      programOrPool: number;
    };
    analyzedCount: number;
    coveredSupplyPct: number;
    coveredValueUsd: number;
    inSellZoneSupplyPct: number;
    inSellZoneValueUsd: number;
    nextWall: SellWall | null;
    walls: SellWall[];
    holders: WhaleProjection[];
    populationPriorMult: number;
    history: HolderHistory;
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

export interface BacktestSummary {
  runId: string;
  computedAt: string;
  sample: {
    totalTokens: number;
    whaleWallTokens: number;
    kolCallEvents: number;
    crowdGraduations: number;
    cohorts: Record<string, number>;
  };
  whaleWalls: {
    nTokens: number;
    nWallsEvaluated: number;
    bandPct: number; // e.g., 0.10 = +/-10%
    predictedSellVolShare: number;
    randomBaselineSellVolShare: number;
    sellVolLift: number;
    sellVolLiftCi95: [number, number];
    wallTouchRate: number;
    wallReversalRate: number;
    randomReversalRate: number;
    reversalLift: number;
    reversalLiftCi95: [number, number];
  };
  kolWindows: {
    nEvents: number;
    kolWindowHitRate: number;
    globalMedianHitRate: number;
    lift: number;
    liftCi95: [number, number];
    medianAbsTimeErrMin: number;
    baselineAbsTimeErrMin: number;
  };
  crowdOdds: {
    nEvaluated: number;
    brierScore: number;
    naiveBrierScore: number;
    brierSkillScore: number;
    calibrationBuckets: {
      bucket: string;
      n: number;
      predictedPct: number;
      actualPct: number;
    }[];
  };
  caveats: string[];
  attestation?: {
    network: "devnet";
    txSignature: string;
    hashSha256: string;
    explorerUrl: string;
  } | null;
}
