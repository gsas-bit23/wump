import test from "node:test";
import assert from "node:assert/strict";
import { parseMintInput } from "../src/lib/parse-mint.ts";
import {
  clusterSellWalls,
  computeWalletHabit,
  DEFAULT_POPULATION_PRIOR_MULT,
  projectWhales,
  shrinkHabitMultiple,
} from "../src/lib/whales.ts";
import { buildKolSummary, DEFAULT_KOL_PRIOR } from "../src/lib/kol-timing.ts";
import { computeCrowdOdds } from "../src/lib/crowd.ts";
import { buildVerdict } from "../src/lib/verdict.ts";
import { budgetLevel, restAllowed } from "../src/lib/budget.ts";

const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const PUMP = "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump";

test("parseMintInput handles raw mints and Solana URLs", () => {
  assert.equal(parseMintInput(WIF)?.address, WIF);
  assert.equal(parseMintInput(`https://pump.fun/coin/${PUMP}`)?.address, PUMP);
  assert.equal(parseMintInput(`pump.fun/${PUMP}`)?.address, PUMP);
  assert.equal(parseMintInput(`https://dexscreener.com/solana/${WIF}`)?.address, WIF);
  assert.equal(parseMintInput(`https://dexscreener.com/solana/${WIF}`)?.kind, "pool_or_mint");
  assert.equal(parseMintInput(`https://gmgn.ai/sol/token/s_abc_${PUMP}`)?.address, PUMP);
  assert.equal(parseMintInput(`https://geckoterminal.com/solana/pools/${WIF}`)?.kind, "pool_or_mint");
  assert.equal(parseMintInput(`https://jup.ag/swap/SOL-${PUMP}`)?.address, PUMP);
  assert.equal(parseMintInput("not-a-mint"), null);
  assert.equal(parseMintInput(""), null);
});

test("computeWalletHabit excludes stables/targetMint, computes median TP & rides-to-zero", () => {
  const habit = computeWalletHabit(
    "WalletA",
    [
      // Should be excluded: WSOL and USDC and targetMint
      { address: "So11111111111111111111111111111111111111112", average_buy_price_usd: "100", average_sell_price_usd: "101", total_sell_count: 50 },
      { address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", average_buy_price_usd: "1", average_sell_price_usd: "1", total_sell_count: 40 },
      { address: PUMP, average_buy_price_usd: "0.01", average_sell_price_usd: "0.90", total_sell_count: 5 },
      // 4 profitable exits: 2x, 3x, 4x, 5x -> median 3.5x
      { address: "Tok1", average_buy_price_usd: "1", average_sell_price_usd: "2", total_sell_count: 2 },
      { address: "Tok2", average_buy_price_usd: "1", average_sell_price_usd: "3", total_sell_count: 3 },
      { address: "Tok3", average_buy_price_usd: "1", average_sell_price_usd: "4", total_sell_count: 1 },
      { address: "Tok4", average_buy_price_usd: "1", average_sell_price_usd: "5", total_sell_count: 4 },
      // 2 losers: 0.5x and 0.05x (ride to zero)
      { address: "Tok5", average_buy_price_usd: "1", average_sell_price_usd: "0.5", total_sell_count: 1 },
      { address: "Tok6", average_buy_price_usd: "1", average_sell_price_usd: "0.05", total_sell_count: 1 },
      // 2 never sold (rides to zero)
      { address: "Tok7", average_buy_price_usd: "1", average_sell_price_usd: null, total_sell_count: 0, total_sell_usd: "0" },
      { address: "Tok8", average_buy_price_usd: "1", average_sell_price_usd: null, total_sell_count: 0, total_sell_usd: "0" },
    ],
    20,
    PUMP,
    2.0,
  );

  assert.equal(habit.nEvaluated, 8);
  assert.equal(habit.nClosed, 6);
  assert.equal(habit.nWins, 4);
  assert.equal(habit.tpMedMult, 3.5);
  assert.equal(habit.effectiveMult, 3.5);
  assert.equal(habit.usedPrior, false);
  assert.ok(Math.abs((habit.ridesToZeroRate ?? 0) - 3 / 8) < 1e-6);
});

test("shrinkHabitMultiple shrinks toward population prior when nWins < 3", () => {
  const s1 = shrinkHabitMultiple(4.0, 1, 1.5, 4, 2.0);
  assert.equal(s1.usedPrior, true);
  assert.ok(Math.abs(s1.effectiveMult - (1 / 3 * 4.0 + 2 / 3 * 2.0)) < 1e-6);

  const s0 = shrinkHabitMultiple(null, 0, null, 0, DEFAULT_POPULATION_PRIOR_MULT);
  assert.equal(s0.usedPrior, true);
  assert.equal(s0.effectiveMult, DEFAULT_POPULATION_PRIOR_MULT);
});

test("projectWhales & clusterSellWalls separate in-sell-zone and above-price walls", () => {
  const makeHabit = (mult: number) => ({
    wallet: "W",
    totalTokens: 10,
    nEvaluated: 10,
    nClosed: 8,
    nWins: 5,
    medExitMult: 1.4,
    tpMedMult: mult,
    tpP25: mult * 0.8,
    tpP75: mult * 1.2,
    effectiveMult: mult,
    usedPrior: false,
    winRate: 0.6,
    ridesToZeroRate: 0.2,
  });

  const currentPrice = 1.0;
  const projections = projectWhales(
    [
      // Below current price -> inSellZone
      { rank: 1, wallet: "W1", label: null, source: "top_holders", balance: 100, supplyPct: 5, valueUsd: 50000, avgBuyPriceUsd: 0.3, unrealizedPnlPct: 233, habit: makeHabit(2.5) }, // 0.75
      { rank: 2, wallet: "W2", label: null, source: "top_holders", balance: 80, supplyPct: 4, valueUsd: 40000, avgBuyPriceUsd: 0.4, unrealizedPnlPct: 150, habit: makeHabit(2.0) }, // 0.80
      // Above current price -> 2 distinct clusters (~1.38 and ~2.80)
      { rank: 3, wallet: "W3", label: null, source: "top_holders", balance: 140, supplyPct: 7, valueUsd: 70000, avgBuyPriceUsd: 0.5, unrealizedPnlPct: 100, habit: makeHabit(2.7) }, // 1.35
      { rank: 4, wallet: "W4", label: null, source: "top_holders", balance: 140, supplyPct: 7, valueUsd: 70000, avgBuyPriceUsd: 0.5, unrealizedPnlPct: 100, habit: makeHabit(2.82) }, // 1.41
      { rank: 5, wallet: "W5", label: null, source: "top_holders", balance: 60, supplyPct: 3, valueUsd: 30000, avgBuyPriceUsd: 0.8, unrealizedPnlPct: 25, habit: makeHabit(3.5) }, // 2.80
    ],
    currentPrice,
  );

  assert.equal(projections.filter((p) => p.inSellZone).length, 2);
  const { walls, nextWall } = clusterSellWalls(projections, currentPrice, 200_000, 5);
  assert.equal(walls.length, 3);
  assert.equal(walls[0].inSellZone, true);
  assert.equal(walls[0].supplyPct, 9);
  assert.ok(nextWall && !nextWall.inSellZone);
  assert.equal(nextWall.supplyPct, 14);
  assert.ok(nextWall.pctFromCurrent > 0.34 && nextWall.pctFromCurrent < 0.42);
  assert.equal(nextWall.liquidityRatio, 0.7); // 140k / 200k
});

test("buildKolSummary shrinks low-sample KOLs and classifies windows", () => {
  const nowSec = 1_700_000_000;
  const shills = [
    { id: 1, channel: "bigkol", ts: new Date((nowSec - 20 * 60) * 1000).toISOString() },
    { id: 2, channel: "tinykol", ts: new Date((nowSec - 10 * 60) * 1000).toISOString() },
  ];
  const timingMap = new Map([
    [
      "bigkol",
      {
        channel: "bigkol",
        x_username: "bigkol_x",
        x_display_name: "Big KOL",
        x_pfp_url: null,
        tg_title: null,
        tg_photo_url: null,
        scored: 50,
        med_time_to_peak_min: 30,
        p25_time_to_peak_min: 10,
        p75_time_to_peak_min: 60,
        med_peak_ret: 0.6,
        med_ret_24h: -0.5,
      },
    ],
    [
      "tinykol",
      {
        channel: "tinykol",
        x_username: null,
        x_display_name: null,
        x_pfp_url: null,
        tg_title: "Tiny Calls",
        tg_photo_url: null,
        scored: 2,
        med_time_to_peak_min: 5,
        p25_time_to_peak_min: 1,
        p75_time_to_peak_min: 15,
        med_peak_ret: 1.0,
        med_ret_24h: -0.8,
      },
    ],
  ]);

  const summary = buildKolSummary(
    shills,
    timingMap,
    new Map([[1, 0.001]]),
    [[nowSec - 600, 0.002, 0.0022, 0.0019, 0.002, 1000]],
    DEFAULT_KOL_PRIOR,
    nowSec,
  );

  assert.equal(summary.recent7dCalls, 2);
  const big = summary.signals.find((s) => s.channel === "bigkol")!;
  const tiny = summary.signals.find((s) => s.channel === "tinykol")!;
  assert.equal(big.usedPrior, false);
  assert.equal(big.medTimeToPeakMin, 30);
  assert.equal(big.windowStatus, "active"); // 20m elapsed, window [10m, 60m]
  assert.equal(tiny.usedPrior, true);
  assert.ok(tiny.medTimeToPeakMin > 30); // shrunk heavily toward 45m prior
  assert.equal(tiny.priceAtCall, 0.002); // looked up from candles
});

test("computeCrowdOdds matches age and mcap bucket only for <48h pump.fun graduates", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  const rows = [
    { age_bucket: "0-1h", mcap_bucket: "30k-60k", n: 267, held_count: 73, held_pct: 0.2734, med_ret: -0.68, p25_ret: -0.94, p75_ret: 0.1 },
    { age_bucket: "0-1h", mcap_bucket: "all", n: 2275, held_count: 623, held_pct: 0.2738, med_ret: -0.9, p25_ret: -0.95, p75_ret: 0.15 },
  ];
  const fresh = computeCrowdOdds({
    isPumpfun: true,
    graduatedAt: "2026-12-13T11:30:00Z",
    mcapUsd: 45_000,
    rows,
    nowMs: now,
  });
  assert.equal(fresh.applicable, true);
  assert.equal(fresh.ageBucket, "0-1h");
  assert.equal(fresh.mcapBucket, "30k-60k");
  assert.equal(fresh.heldPct, 0.2734);

  const stale = computeCrowdOdds({
    isPumpfun: true,
    graduatedAt: "2026-12-10T00:00:00Z",
    mcapUsd: 45_000,
    rows,
    nowMs: now,
  });
  assert.equal(stale.applicable, false);
});

test("buildVerdict composes concise multi-layer sentence", () => {
  const res = buildVerdict({
    nextWall: {
      id: "wall-1",
      lowPriceUsd: 0.0013,
      highPriceUsd: 0.0015,
      centerPriceUsd: 0.00138,
      pctFromCurrent: 0.38,
      inSellZone: false,
      supplyPct: 14,
      valueUsd: 120_000,
      liquidityRatio: 0.6,
      whaleCount: 4,
      weightedHabitMult: 3.1,
      wallets: ["A", "B"],
    },
    inSellZoneSupplyPct: 2,
    analyzedWhales: 12,
    kols: {
      totalCallsAllTime: 3,
      recent7dCalls: 2,
      uniqueKols7d: 2,
      uniqueKolsAllTime: 2,
      signals: [],
      headlineMin: 40,
      headlinePeakRet: 0.6,
      headlineRet24h: -0.5,
      priorUsed: false,
    },
    crowd: {
      applicable: true,
      graduatedAt: "2026-12-13T00:00:00Z",
      ageHours: 0.5,
      ageBucket: "0-1h",
      mcapBucket: "30k-60k",
      n: 267,
      heldCount: 73,
      heldPct: 0.28,
      medRet: -0.68,
      p25Ret: -0.94,
      p75Ret: 0.1,
    },
  });
  assert.match(res.verdict, /Top holders' past exits cluster at ~3\.10x their entry \(\+38% from here, 14\.0% supply\)/);
  assert.match(res.verdict, /KOL past-call pattern: median peak ~40 min/);
  assert.match(res.verdict, /28% of similar past grads held/);
  assert.match(res.verdict, /historical pattern, not a forecast/);
});

test("budget guard enforces 80k cap", () => {
  assert.equal(budgetLevel(10_000, 80_000), "ok");
  assert.equal(budgetLevel(65_000, 80_000), "tight");
  assert.equal(budgetLevel(80_000, 80_000), "killed");
  assert.equal(restAllowed(79_999, 80_000), true);
  assert.equal(restAllowed(80_000, 80_000), false);
});
