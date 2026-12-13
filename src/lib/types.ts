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
  priceAtCall: number | null;
  scored: number;
  usedPrior: boolean;
  medTimeToPeakMin: number;
  p25TimeToPeakMin: number;
  p75TimeToPeakMin: number;
  medPeakRet: number;
  medRet24h: number;
  windowStartSec: number;
  windowPeakSec: number;
  windowEndSec: number;
  projectedPeakPriceUsd: number | null;
  windowStatus: "upcoming" | "active" | "passed";
  recent7d: boolean;
}

export interface KolSummary {
  totalCallsAllTime: number;
  recent7dCalls: number;
  uniqueKols7d: number;
  uniqueKolsAllTime: number;
  signals: KolCallSignal[];
  headlineMin: number | null;
  headlinePeakRet: number | null;
  headlineRet24h: number | null;
  priorUsed: boolean;
}

export interface CrowdOdds {
  applicable: boolean;
  reason?: string;
  graduatedAt: string | null;
  ageHours: number | null;
  ageBucket: string | null;
  mcapBucket: string | null;
  n: number;
  heldCount: number;
  heldPct: number; // 0..1
  medRet: number | null;
  p25Ret: number | null;
  p75Ret: number | null;
}

export interface SellMap {
  mint: string;
  computedAt: string;
  expiresAt: string;
  cached: boolean;
  token: TokenMeta;
  verdict: string;
  verdictParts: {
    whale: string | null;
    kol: string | null;
    crowd: string | null;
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
  };
  kols: KolSummary;
  crowd: CrowdOdds;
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
