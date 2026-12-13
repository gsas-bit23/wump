import type { HolderHistory, SellWall, WalletHabit, WhaleProjection } from "./types";

// Quote assets, stablecoins, LSTs & major wrapped bluechips excluded from take-profit habit math
export const EXCLUDED_HABIT_MINTS = new Set<string>([
  "So11111111111111111111111111111111111111112", // WSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL
  "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", // jupSOL
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm", // INF
  "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4", // JLP
  "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX", // USDH
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA", // USDS
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", // WBTC
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", // WETH
]);

export const DEFAULT_POPULATION_PRIOR_MULT = 1.85;
export const MIN_TP_SAMPLES = 3;
export const TP_MIN_MULTIPLE = 1.05;
export const MAX_MULTIPLE_CAP = 50;
export const RIDE_TO_ZERO_SELL_MULT = 0.15;

export interface RawWalletTokenStat {
  address?: string | null;
  average_buy_price_usd?: string | number | null;
  average_sell_price_usd?: string | number | null;
  total_buy_count?: number | null;
  total_sell_count?: number | null;
  total_buy_usd?: string | number | null;
  total_sell_usd?: string | number | null;
  realized_pnl_usd?: string | number | null;
  unrealized_pnl_usd?: string | number | null;
}

export function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Compute a wallet's habitual exit stats from CoinGecko /onchain/wallets/{addr}/pnl token_stats.
 * Excludes stablecoins/SOL and the targetMint being analyzed (no self-leakage).
 */
export function computeWalletHabit(
  wallet: string,
  tokenStats: RawWalletTokenStat[],
  totalTokens: number,
  targetMint?: string | null,
  priorMult = DEFAULT_POPULATION_PRIOR_MULT,
): WalletHabit {
  const closedMults: number[] = [];
  const tpMults: number[] = [];
  let nEvaluated = 0;
  let r2zCount = 0;

  for (const row of tokenStats) {
    const addr = row.address ?? "";
    if (!addr || EXCLUDED_HABIT_MINTS.has(addr)) continue;
    if (targetMint && addr === targetMint) continue;

    const avgBuy = Number(row.average_buy_price_usd ?? 0);
    if (!Number.isFinite(avgBuy) || avgBuy <= 0) continue;

    nEvaluated++;
    const sellCount = Number(row.total_sell_count ?? 0);
    const avgSell = Number(row.average_sell_price_usd ?? 0);
    const totalSellUsd = Number(row.total_sell_usd ?? 0);

    if (sellCount > 0 && Number.isFinite(avgSell) && avgSell > 0) {
      const rawMult = avgSell / avgBuy;
      if (!Number.isFinite(rawMult) || rawMult <= 0) continue;
      const mult = Math.min(MAX_MULTIPLE_CAP, rawMult);
      closedMults.push(mult);
      if (mult >= TP_MIN_MULTIPLE) {
        tpMults.push(mult);
      }
      if (mult < RIDE_TO_ZERO_SELL_MULT) {
        r2zCount++;
      }
    } else if (sellCount === 0 && totalSellUsd === 0) {
      // Never sold (often dead bag / rode to zero)
      r2zCount++;
    }
  }

  closedMults.sort((a, b) => a - b);
  tpMults.sort((a, b) => a - b);

  const nClosed = closedMults.length;
  const nWins = tpMults.length;
  const medExitMult = percentile(closedMults, 0.5);
  const tpMedMult = percentile(tpMults, 0.5);
  const tpP25 = percentile(tpMults, 0.25);
  const tpP75 = percentile(tpMults, 0.75);
  const winRate = nClosed > 0 ? nWins / nClosed : null;
  const ridesToZeroRate = nEvaluated > 0 ? r2zCount / nEvaluated : null;

  const { effectiveMult, usedPrior } = shrinkHabitMultiple(
    tpMedMult,
    nWins,
    medExitMult,
    nClosed,
    priorMult,
  );

  return {
    wallet,
    totalTokens: Math.max(totalTokens, nEvaluated),
    nEvaluated,
    nClosed,
    nWins,
    medExitMult,
    tpMedMult,
    tpP25,
    tpP75,
    effectiveMult,
    usedPrior,
    winRate,
    ridesToZeroRate,
  };
}

/**
 * Empirical-Bayes shrinkage to population prior when a wallet has fewer than MIN_TP_SAMPLES profitable exits.
 */
export function shrinkHabitMultiple(
  tpMedMult: number | null,
  nWins: number,
  medExitMult: number | null,
  nClosed: number,
  priorMult = DEFAULT_POPULATION_PRIOR_MULT,
): { effectiveMult: number; usedPrior: boolean } {
  const safePrior = Number.isFinite(priorMult) && priorMult >= 1.1 ? priorMult : DEFAULT_POPULATION_PRIOR_MULT;

  if (tpMedMult != null && Number.isFinite(tpMedMult) && tpMedMult >= TP_MIN_MULTIPLE) {
    if (nWins >= MIN_TP_SAMPLES) {
      return { effectiveMult: clamp(tpMedMult, 1.05, 25), usedPrior: false };
    }
    const w = nWins / MIN_TP_SAMPLES;
    return {
      effectiveMult: clamp(w * tpMedMult + (1 - w) * safePrior, 1.05, 25),
      usedPrior: true,
    };
  }

  // No profitable exits observed; blend cautious exit behavior with prior
  if (medExitMult != null && Number.isFinite(medExitMult) && nClosed >= MIN_TP_SAMPLES) {
    const cautious = clamp(Math.max(1.05, medExitMult), 1.05, 5);
    return {
      effectiveMult: clamp(0.35 * cautious + 0.65 * safePrior, 1.05, 25),
      usedPrior: true,
    };
  }

  return { effectiveMult: safePrior, usedPrior: true };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export interface HolderInput {
  rank: number;
  wallet: string;
  label: string | null;
  source: "top_holders" | "top_traders";
  balance: number;
  supplyPct: number;
  valueUsd: number;
  avgBuyPriceUsd: number;
  unrealizedPnlPct: number | null;
  habit: WalletHabit;
}

export function projectWhales(
  holders: HolderInput[],
  currentPriceUsd: number,
): WhaleProjection[] {
  return holders
    .filter((h) => h.avgBuyPriceUsd > 0 && h.valueUsd > 0)
    .map((h) => {
      const projectedSellPriceUsd = h.avgBuyPriceUsd * h.habit.effectiveMult;
      const pctFromCurrent =
        currentPriceUsd > 0 ? projectedSellPriceUsd / currentPriceUsd - 1 : 0;
      const inSellZone = currentPriceUsd > 0 && projectedSellPriceUsd <= currentPriceUsd;
      return {
        ...h,
        projectedSellPriceUsd,
        pctFromCurrent,
        inSellZone,
      };
    })
    .sort((a, b) => b.valueUsd - a.valueUsd);
}

interface InternalCluster {
  members: WhaleProjection[];
  inSellZone: boolean;
  centerLog: number;
  weight: number;
}

function makeCluster(members: WhaleProjection[], inSellZone: boolean): InternalCluster {
  let weight = 0;
  let logSum = 0;
  for (const m of members) {
    const w = Math.max(m.valueUsd, m.supplyPct * 100, 1);
    weight += w;
    logSum += Math.log(m.projectedSellPriceUsd) * w;
  }
  return {
    members,
    inSellZone,
    centerLog: logSum / Math.max(weight, 1e-9),
    weight,
  };
}

function agglomerateSide(
  items: WhaleProjection[],
  inSellZone: boolean,
  maxClusters: number,
  minLogGap = Math.log(1.18), // merge bands closer than 18%
): InternalCluster[] {
  if (!items.length) return [];
  const sorted = [...items].sort((a, b) => a.projectedSellPriceUsd - b.projectedSellPriceUsd);
  const clusters: InternalCluster[] = sorted.map((m) => makeCluster([m], inSellZone));

  while (clusters.length > 1) {
    let bestIdx = -1;
    let bestGap = Infinity;
    for (let i = 0; i < clusters.length - 1; i++) {
      const gap = Math.abs(clusters[i + 1].centerLog - clusters[i].centerLog);
      if (gap < bestGap) {
        bestGap = gap;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    if (clusters.length <= maxClusters && bestGap >= minLogGap) break;
    const merged = makeCluster(
      [...clusters[bestIdx].members, ...clusters[bestIdx + 1].members],
      inSellZone,
    );
    clusters.splice(bestIdx, 2, merged);
  }
  return clusters;
}

/**
 * Cluster projected whale sell levels into 3-5 supply/USD-weighted sell walls,
 * keeping "already in sell zone" (<= current price) separated from upcoming walls (> current price).
 */
export function clusterSellWalls(
  projections: WhaleProjection[],
  currentPriceUsd: number,
  liquidityUsd: number | null,
  maxTotalWalls = 5,
): { walls: SellWall[]; nextWall: SellWall | null } {
  if (!projections.length || !(currentPriceUsd > 0)) {
    return { walls: [], nextWall: null };
  }

  // Filter out extreme distant projections (> 20x above current or < 0.05x below) from chart walls
  // so bands stay meaningful around current market price, while keeping them if nothing else exists.
  const reasonable = projections.filter(
    (p) =>
      p.projectedSellPriceUsd >= currentPriceUsd * 0.05 &&
      p.projectedSellPriceUsd <= currentPriceUsd * 20,
  );
  const pool = reasonable.length ? reasonable : projections;

  const below = pool.filter((p) => p.inSellZone);
  const above = pool.filter((p) => !p.inSellZone);

  const maxBelow = above.length ? Math.min(2, Math.max(1, maxTotalWalls - 3)) : maxTotalWalls;
  const maxAbove = below.length ? Math.max(1, maxTotalWalls - Math.min(below.length, maxBelow)) : maxTotalWalls;

  const clusters = [
    ...agglomerateSide(below, true, maxBelow),
    ...agglomerateSide(above, false, maxAbove),
  ].sort((a, b) => a.centerLog - b.centerLog);

  const walls: SellWall[] = clusters.map((c, idx) => {
    const centerPriceUsd = Math.exp(c.centerLog);
    const prices = c.members.map((m) => m.projectedSellPriceUsd);
    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    // Give single-whale or ultra-tight bands a +/- 3.5% visual thickness
    const pad = centerPriceUsd * 0.035;
    const lowPriceUsd = Math.min(rawMin, centerPriceUsd - pad);
    const highPriceUsd = Math.max(rawMax, centerPriceUsd + pad);
    const supplyPct = c.members.reduce((s, m) => s + m.supplyPct, 0);
    const valueUsd = c.members.reduce((s, m) => s + m.valueUsd, 0);
    const wMult =
      c.members.reduce((s, m) => s + m.habit.effectiveMult * Math.max(m.valueUsd, 1), 0) /
      Math.max(
        c.members.reduce((s, m) => s + Math.max(m.valueUsd, 1), 0),
        1,
      );

    return {
      id: `wall-${idx + 1}`,
      lowPriceUsd,
      highPriceUsd,
      centerPriceUsd,
      pctFromCurrent: centerPriceUsd / currentPriceUsd - 1,
      inSellZone: c.inSellZone,
      supplyPct: Math.round(supplyPct * 1000) / 1000,
      valueUsd: Math.round(valueUsd * 100) / 100,
      liquidityRatio:
        liquidityUsd && liquidityUsd > 0
          ? Math.round((valueUsd / liquidityUsd) * 100) / 100
          : null,
      whaleCount: c.members.length,
      weightedHabitMult: Math.round(wMult * 100) / 100,
      wallets: c.members.map((m) => m.wallet),
    };
  });

  // Next wall: nearest upcoming wall above current price (preferring walls with meaningful weight)
  const aboveWalls = walls.filter((w) => !w.inSellZone).sort((a, b) => a.centerPriceUsd - b.centerPriceUsd);
  const belowWalls = walls.filter((w) => w.inSellZone).sort((a, b) => b.supplyPct - a.supplyPct);
  const nextWall = aboveWalls[0] ?? belowWalls[0] ?? null;

  return { walls, nextWall };
}

/**
 * Descriptive facts about today's profiled top holders (no prediction):
 * who is underwater vs their own cost basis, median cost basis vs price, and their own past exit multiples.
 */
export function describeHolders(projections: WhaleProjection[], currentPriceUsd: number): HolderHistory {
  const withCost = projections.filter((p) => p.avgBuyPriceUsd > 0);
  const under = currentPriceUsd > 0 ? withCost.filter((p) => p.avgBuyPriceUsd > currentPriceUsd) : [];
  const costs = withCost.map((p) => p.avgBuyPriceUsd).sort((a, b) => a - b);
  const medCost = percentile(costs, 0.5);
  const exits = withCost
    .filter((p) => p.habit.nClosed >= MIN_TP_SAMPLES && p.habit.medExitMult != null)
    .map((p) => p.habit.medExitMult as number)
    .sort((a, b) => a - b);
  const round2 = (v: number) => Math.round(v * 100) / 100;
  return {
    profiled: withCost.length,
    underwaterCount: under.length,
    underwaterSupplyPct: round2(under.reduce((s, p) => s + p.supplyPct, 0)),
    profiledSupplyPct: round2(withCost.reduce((s, p) => s + p.supplyPct, 0)),
    medianCostBasisUsd: medCost,
    medianCostVsPrice: medCost && currentPriceUsd > 0 ? currentPriceUsd / medCost - 1 : null,
    medianPastExitMult: exits.length ? round2(percentile(exits, 0.5) as number) : null,
    holdersWithExitHistory: exits.length,
  };
}
