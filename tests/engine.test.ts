import test from "node:test";
import assert from "node:assert/strict";
import { parseMintInput } from "../src/lib/parse-mint.ts";
import {
  clusterSellWalls,
  computeWalletHabit,
  DEFAULT_POPULATION_PRIOR_MULT,
  describeHolders,
  projectWhales,
  shrinkHabitMultiple,
} from "../src/lib/whales.ts";
import { buildKolSummary, emptyKolSummary, pooledHdrWidth, pooledHistogram, toPooledCounts } from "../src/lib/kol-timing.ts";
import { c2Eligibility, crowdHold, holdBucket } from "../src/lib/crowd.ts";
import { fmtWindow } from "../src/lib/format.ts";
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

test("buildKolSummary uses K3 windows: per-KOL with >= 10 resolved calls, pooled otherwise; no peak size", () => {
  const nowSec = 1_700_000_000;
  const shills = [
    { id: 1, channel: "bigkol", ts: new Date((nowSec - 20 * 60) * 1000).toISOString() },
    { id: 2, channel: "tinykol", ts: new Date((nowSec - 10 * 60) * 1000).toISOString() },
    { id: 3, channel: "bigkol", ts: new Date((nowSec - 9 * 86400) * 1000).toISOString() },
  ];
  const pooled = pooledHistogram([...Array(500).fill(5), ...Array(100).fill(600)]);
  const summary = buildKolSummary({
    shills,
    profiles: new Map([["bigkol", { channel: "bigkol", x_username: "bigkol_x", x_display_name: "Big KOL", x_pfp_url: null, tg_title: null, tg_photo_url: null }]]),
    ttpByChannel: new Map([
      ["bigkol", Array(40).fill(900)],
      ["tinykol", [600, 700, 800]],
    ]),
    pooled,
    outcomePriceByShillId: new Map([[1, 0.001]]),
    candles: [[nowSec - 600, 0.002, 0.0022, 0.0019, 0.002, 1000]],
    nowSec,
  });
  assert.equal(summary.totalCallsAllTime, 3);
  assert.equal(summary.recent7dCalls, 2);
  assert.equal(summary.uniqueKolsAllTime, 2);
  assert.equal(summary.signals.length, 2); // latest call per KOL
  assert.equal(summary.headline?.channel, "tinykol"); // most recent call
  const big = summary.signals.find((s) => s.channel === "bigkol")!;
  const tiny = summary.signals.find((s) => s.channel === "tinykol")!;
  assert.equal(big.source, "kol");
  assert.equal(big.nHistory, 40);
  assert.ok(big.windowStartMin > tiny.windowStartMin, "late-peaking KOL window sits later");
  assert.ok(big.windowEndMin <= 1440);
  assert.equal(big.windowStatus, "upcoming"); // 20 min after the call, window starts later
  assert.equal(big.priceAtCall, 0.001);
  assert.equal(tiny.source, "pooled");
  assert.equal(tiny.priceAtCall, 0.002); // looked up from candles
  assert.deepEqual(
    { s: summary.pooledWindow?.startMin, e: summary.pooledWindow?.endMin },
    { s: tiny.windowStartMin, e: tiny.windowEndMin },
  );
  assert.ok(!("medPeakRet" in big) && !("projectedPeakPriceUsd" in big));
  // windows share the pooled HDR50 width in log1p space
  const w = (x: { windowStartMin: number; windowEndMin: number }) => Math.log1p(x.windowEndMin) - Math.log1p(x.windowStartMin);
  assert.ok(Math.abs(w(tiny) - pooledHdrWidth(pooled)) < 0.01);
});

test("buildKolSummary without a pooled histogram returns counts but no windows", () => {
  const s = buildKolSummary({
    shills: [{ id: 1, channel: "a", ts: new Date().toISOString() }],
    profiles: new Map(),
    ttpByChannel: new Map(),
    pooled: toPooledCounts(null),
    outcomePriceByShillId: new Map(),
    candles: [],
  });
  assert.equal(s.totalCallsAllTime, 1);
  assert.equal(s.signals.length, 0);
  assert.equal(s.headline, null);
});

test("C2 hold buckets and eligibility", () => {
  assert.equal(holdBucket(0.05), "low");
  assert.equal(holdBucket(0.1799), "low");
  assert.equal(holdBucket(0.18), "medium");
  assert.equal(holdBucket(0.399), "medium");
  assert.equal(holdBucket(0.4), "high");
  assert.equal(holdBucket(Number.NaN), "low");
  assert.equal(c2Eligibility(null).ok, false);
  const pod = { mint: "M", launchpad: "pumpfun", graduated_at: "2026-12-13T00:00:00Z", ttg_s: 600, p0: 0.00003, mayhem: false, curve: "C", pool: "P" };
  assert.equal(c2Eligibility(pod).ok, true);
  assert.equal(c2Eligibility({ ...pod, p0: null }).ok, false);
  assert.equal(c2Eligibility({ ...pod, launchpad: "bonk" }).ok, false);
  const now = Date.parse("2026-12-13T02:00:00Z");
  const h = crowdHold({ status: "ok", prob: 0.55, graduatedAt: pod.graduated_at, nowMs: now });
  assert.equal(h.bucket, "high");
  assert.equal(h.minutesSinceGraduation, 120);
  assert.equal(h.outcomeWindowPassed, true);
  assert.ok(!("prob" in h), "precise probability is not exposed");
  const nd = crowdHold({ status: "no_data", reason: "x" });
  assert.equal(nd.bucket, null);
});

test("describeHolders reports underwater share, cost basis and past exits (descriptive only)", () => {
  const habit = (nClosed: number, med: number | null) => ({
    wallet: "w", totalTokens: 10, nEvaluated: 10, nClosed, nWins: 2, medExitMult: med, tpMedMult: null, tpP25: null, tpP75: null,
    effectiveMult: 1.85, usedPrior: true, winRate: null, ridesToZeroRate: null,
  });
  const proj = projectWhales(
    [
      { rank: 1, wallet: "A", label: null, source: "top_holders", balance: 1, supplyPct: 5, valueUsd: 100, avgBuyPriceUsd: 2, unrealizedPnlPct: null, habit: habit(5, 0.8) },
      { rank: 2, wallet: "B", label: null, source: "top_holders", balance: 1, supplyPct: 3, valueUsd: 90, avgBuyPriceUsd: 0.5, unrealizedPnlPct: null, habit: habit(4, 2) },
      { rank: 3, wallet: "C", label: null, source: "top_holders", balance: 1, supplyPct: 1, valueUsd: 80, avgBuyPriceUsd: 1.5, unrealizedPnlPct: null, habit: habit(1, 9) },
    ],
    1,
  );
  const d = describeHolders(proj, 1);
  assert.equal(d.profiled, 3);
  assert.equal(d.underwaterCount, 2); // A (cost 2) and C (cost 1.5) above price 1
  assert.equal(d.underwaterSupplyPct, 6);
  assert.equal(d.medianCostBasisUsd, 1.5);
  assert.equal(d.holdersWithExitHistory, 2); // C has < 3 closed tokens
  assert.equal(d.medianPastExitMult, 1.4);
});

test("buildVerdict uses only supported claims (K3 timing, C2 bucket, descriptive holders)", () => {
  const nowSec = 1_700_000_000;
  const kols = buildKolSummary({
    shills: [{ id: 1, channel: "bigkol", ts: new Date((nowSec - 600) * 1000).toISOString() }],
    profiles: new Map([["bigkol", { channel: "bigkol", x_username: null, x_display_name: "Big KOL", x_pfp_url: null, tg_title: null, tg_photo_url: null }]]),
    ttpByChannel: new Map([["bigkol", Array(40).fill(30)]]),
    pooled: pooledHistogram([...Array(500).fill(5), ...Array(100).fill(600)]),
    outcomePriceByShillId: new Map(),
    candles: [],
    nowSec,
  });
  const res = buildVerdict({
    kols,
    crowd: crowdHold({ status: "ok", prob: 0.1, graduatedAt: "2026-12-13T00:00:00Z" }),
    history: { profiled: 20, underwaterCount: 14, underwaterSupplyPct: 9, profiledSupplyPct: 20, medianCostBasisUsd: 1, medianCostVsPrice: -0.2, medianPastExitMult: 1.1, holdersWithExitHistory: 12 },
  });
  assert.match(res.verdict, /^Big KOL's past calls usually peaked \S+–\S+ after posting/);
  assert.match(res.verdict, /Hold odds at graduation: LOW/);
  assert.match(res.verdict, /14 of 20 top holders underwater/);
  assert.doesNotMatch(res.verdict, /forecast|predict|will sell|sell zone|wall|\+\d+% peak/i);
  const empty = buildVerdict({ kols: emptyKolSummary(), crowd: crowdHold({ status: "no_data" }), history: { profiled: 0, underwaterCount: 0, underwaterSupplyPct: 0, profiledSupplyPct: 0, medianCostBasisUsd: null, medianCostVsPrice: null, medianPastExitMult: null, holdersWithExitHistory: 0 } });
  assert.match(empty.verdict, /No tracked callers/);
});

test("fmtWindow renders compact window edges", () => {
  assert.equal(fmtWindow(25, 541.2), "25m–9h");
  assert.equal(fmtWindow(0, 26.3), "0–26m");
  assert.equal(fmtWindow(5, 163), "5m–2h 43m");
  assert.equal(fmtWindow(52, 1440), "52m–24h");
});

test("budget guard enforces 80k cap", () => {
  assert.equal(budgetLevel(10_000, 80_000), "ok");
  assert.equal(budgetLevel(65_000, 80_000), "tight");
  assert.equal(budgetLevel(80_000, 80_000), "killed");
  assert.equal(restAllowed(79_999, 80_000), true);
  assert.equal(restAllowed(80_000, 80_000), false);
});
