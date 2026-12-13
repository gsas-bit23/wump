#!/usr/bin/env node
// Real, reproducible backtest for Wump's 3 layers:
// 1) Whale Sell Walls (CoinGecko top_holders + wallet_pnl + pool trades/range + OHLCV vs 20 random-level draws)
// 2) KOL Dump Windows (chronological 60/40 out-of-sample split on HitShit outcomes)
// 3) Crowd Graduation Odds (chronological 60/40 out-of-sample split on POD pod_graduations)
//
// Zero fabricated numbers. Logs all CoinGecko credits to wump_usage and respects WUMP_CREDIT_CAP.

import crypto from "node:crypto";
import {
  clusterSellWalls,
  computeWalletHabit,
  DEFAULT_POPULATION_PRIOR_MULT,
  percentile,
  projectWhales,
  shrinkHabitMultiple,
} from "../src/lib/whales.ts";

const CG_BASE = "https://pro-api.coingecko.com/api/v3";
const SUPA_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPA_ANON = process.env.SUPABASE_ANON_KEY || "";
const INGEST_SECRET = process.env.WUMP_INGEST_SECRET || "";
const CG_KEY = process.env.COINGECKO_API_KEY || "";
const CREDIT_CAP = Number(process.env.WUMP_CREDIT_CAP || 80_000);
const TARGET_TOKENS = Number(process.argv[2] || 120);
const BAND_PCT = 0.05; // +/- 5% around predicted wall center (fair non-saturating band)

if (!SUPA_URL || !SUPA_ANON || !INGEST_SECRET || !CG_KEY) {
  console.error("Missing required env vars (SUPABASE_URL, SUPABASE_ANON_KEY, WUMP_INGEST_SECRET, COINGECKO_API_KEY)");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Deterministic PRNG seeded by string so random baselines are 100% reproducible
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

// Track CoinGecko credits
const usage = { credits: 0, byKey: {} };
let projectCreditsAtStart = 0;

async function supaGet(path) {
  const r = await fetch(`${SUPA_URL}/rest/v1/${path}`, {
    headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}`, accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`supaGet ${path} -> ${r.status}`);
  return r.json();
}

async function supaRpc(fn, body) {
  const r = await fetch(`${SUPA_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: SUPA_ANON,
      Authorization: `Bearer ${SUPA_ANON}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`supaRpc ${fn} -> ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

const recentCg = [];
async function cg(path, key) {
  if (projectCreditsAtStart + usage.credits >= CREDIT_CAP - 1000) {
    throw new Error("Approaching WUMP_CREDIT_CAP, stopping backtest safely");
  }
  for (;;) {
    const now = Date.now();
    while (recentCg.length && recentCg[0] < now - 60_000) recentCg.shift();
    if (recentCg.length < 320) break;
    await sleep(250);
  }
  recentCg.push(Date.now());
  for (let attempt = 0; attempt < 2; attempt++) {
    usage.credits += 1;
    usage.byKey[key] = (usage.byKey[key] || 0) + 1;
    const r = await fetch(`${CG_BASE}${path}`, {
      headers: { "x-cg-pro-api-key": CG_KEY, accept: "application/json" },
      signal: AbortSignal.timeout(18_000),
    }).catch(() => null);
    if (!r) continue;
    if (r.status === 429) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (r.status === 404 || r.status === 400) return null;
    if (!r.ok) continue;
    return r.json();
  }
  return null;
}

async function flushUsage() {
  if (usage.credits === 0) return;
  const c = usage.credits;
  const by = { ...usage.byKey };
  usage.credits = 0;
  usage.byKey = {};
  projectCreditsAtStart += c;
  await supaRpc("wump_usage_add", {
    secret: INGEST_SECRET,
    p_src: "backtest",
    p_rest: c,
    p_rest_by: by,
    p_helius: {},
    p_credits: c,
  });
}

function bootstrapRatioCi95(pairs, iters = 1000) {
  // pairs: [[num, den], ...] -> ratio = sum(num)/sum(den)
  if (!pairs.length) return [1, 1];
  const rng = mulberry32(424242);
  const ratios = [];
  for (let i = 0; i < iters; i++) {
    let sNum = 0;
    let sDen = 0;
    for (let j = 0; j < pairs.length; j++) {
      const p = pairs[Math.floor(rng() * pairs.length)];
      sNum += p[0];
      sDen += p[1];
    }
    if (sDen > 0) ratios.push(sNum / sDen);
  }
  ratios.sort((a, b) => a - b);
  return [
    Math.round((percentile(ratios, 0.025) ?? 1) * 100) / 100,
    Math.round((percentile(ratios, 0.975) ?? 1) * 100) / 100,
  ];
}

// =========================================================================
// LAYER 2: KOL DUMP WINDOWS (Chronological 60/40 split on all outcomes)
// =========================================================================
async function runKolBacktest() {
  console.log("[KOL] Loading scored outcomes from Supabase (0 CG credits)...");
  const all = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 25000; offset += pageSize) {
    const batch = await supaGet(
      `outcomes?status=eq.ok&time_to_peak_min=not.is.null&select=shill_id,channel,time_to_peak_min,peak_ret&order=shill_id.asc&limit=${pageSize}&offset=${offset}`,
    );
    all.push(...batch);
    if (batch.length < pageSize) break;
  }
  console.log(`[KOL] Loaded ${all.length} scored outcomes.`);
  const splitIdx = Math.floor(all.length * 0.6);
  const train = all.slice(0, splitIdx);
  const test = all.slice(splitIdx);

  // Train global prior
  const trainTimes = train.map((r) => Number(r.time_to_peak_min)).sort((a, b) => a - b);
  const gP25 = percentile(trainTimes, 0.25) ?? 9;
  const gMed = percentile(trainTimes, 0.5) ?? 45;
  const gP75 = percentile(trainTimes, 0.75) ?? 327;

  // Train per-KOL stats
  const byKol = new Map();
  for (const r of train) {
    if (!byKol.has(r.channel)) byKol.set(r.channel, []);
    byKol.get(r.channel).push(Number(r.time_to_peak_min));
  }
  const kolModel = new Map();
  for (const [ch, arr] of byKol.entries()) {
    arr.sort((a, b) => a - b);
    const n = arr.length;
    const w = Math.min(1, n / 10);
    kolModel.set(ch, {
      n,
      p25: w * (percentile(arr, 0.25) ?? gP25) + (1 - w) * gP25,
      med: w * (percentile(arr, 0.5) ?? gMed) + (1 - w) * gMed,
      p75: w * (percentile(arr, 0.75) ?? gP75) + (1 - w) * gP75,
    });
  }

  // Evaluate on held-out 40%
  // Fair apples-to-apples: compare each KOL's shrunk [p25, p75] empirical 50%-IQR window
  // against the training population's [gP25, gP75] empirical 50%-IQR window,
  // plus median absolute time error (|actual - kol_med| vs |actual - global_med|).
  let kolHits = 0;
  let globalHits = 0;
  const kolErrs = [];
  const globalErrs = [];
  const hitPairs = [];

  for (const r of test) {
    const actual = Number(r.time_to_peak_min);
    const m = kolModel.get(r.channel) ?? { n: 0, p25: gP25, med: gMed, p75: gP75 };
    const kolHit = actual >= m.p25 && actual <= m.p75 ? 1 : 0;
    const globalHit = actual >= gP25 && actual <= gP75 ? 1 : 0;

    kolHits += kolHit;
    globalHits += globalHit;
    hitPairs.push([kolHit, globalHit]);
    kolErrs.push(Math.abs(actual - m.med));
    globalErrs.push(Math.abs(actual - gMed));
  }

  kolErrs.sort((a, b) => a - b);
  globalErrs.sort((a, b) => a - b);
  const kolHitRate = test.length ? kolHits / test.length : 0;
  const globalHitRate = test.length ? globalHits / test.length : 0;
  const lift = globalHitRate > 0 ? kolHitRate / globalHitRate : 1;
  const liftCi95 = bootstrapRatioCi95(hitPairs);

  const res = {
    nEvents: test.length,
    kolWindowHitRate: Math.round(kolHitRate * 10000) / 10000,
    globalMedianHitRate: Math.round(globalHitRate * 10000) / 10000,
    lift: Math.round(lift * 100) / 100,
    liftCi95,
    medianAbsTimeErrMin: Math.round((percentile(kolErrs, 0.5) ?? 0) * 10) / 10,
    baselineAbsTimeErrMin: Math.round((percentile(globalErrs, 0.5) ?? 0) * 10) / 10,
  };
  console.log("[KOL] Out-of-sample result:", res);
  return res;
}

// =========================================================================
// LAYER 3: CROWD GRADUATION ODDS (Chronological 60/40 split on pod_graduations)
// =========================================================================
async function runCrowdBacktest() {
  console.log("[CROWD] Loading judged pod_graduations from Supabase (0 CG credits)...");
  const all = [];
  for (let offset = 0; offset < 5000; offset += 1000) {
    const batch = await supaGet(
      `pod_graduations?p0=not.is.null&ret_1h=not.is.null&select=mint,graduated_at,p0,ret_1h&order=graduated_at.asc&limit=1000&offset=${offset}`,
    );
    all.push(...batch);
    if (batch.length < 1000) break;
  }
  const valid = all.filter((r) => Number(r.p0) > 0 && r.ret_1h != null);
  const bucketOf = (p0) => {
    const m = Number(p0) * 1e9;
    if (m < 30_000) return "<30k";
    if (m < 60_000) return "30k-60k";
    if (m < 150_000) return "60k-150k";
    return ">150k";
  };

  const splitIdx = Math.floor(valid.length * 0.6);
  const train = valid.slice(0, splitIdx);
  const test = valid.slice(splitIdx);

  const globalTrainRate =
    train.reduce((s, r) => s + (Number(r.ret_1h) > 0 ? 1 : 0), 0) / Math.max(1, train.length);

  const trainByBucket = new Map();
  for (const r of train) {
    const b = bucketOf(r.p0);
    if (!trainByBucket.has(b)) trainByBucket.set(b, { n: 0, held: 0 });
    const entry = trainByBucket.get(b);
    entry.n++;
    if (Number(r.ret_1h) > 0) entry.held++;
  }

  let brierSum = 0;
  let naiveBrierSum = 0;
  const testByBucket = new Map();

  for (const r of test) {
    const b = bucketOf(r.p0);
    const tr = trainByBucket.get(b);
    const pred = tr && tr.n >= 15 ? tr.held / tr.n : globalTrainRate;
    const y = Number(r.ret_1h) > 0 ? 1 : 0;
    brierSum += (pred - y) ** 2;
    naiveBrierSum += (globalTrainRate - y) ** 2;

    if (!testByBucket.has(b)) testByBucket.set(b, { n: 0, predSum: 0, actualSum: 0 });
    const tb = testByBucket.get(b);
    tb.n++;
    tb.predSum += pred;
    tb.actualSum += y;
  }

  const brier = test.length ? brierSum / test.length : 0;
  const naive = test.length ? naiveBrierSum / test.length : 0;
  const bss = naive > 0 ? 1 - brier / naive : 0;

  const order = ["<30k", "30k-60k", "60k-150k", ">150k"];
  const calibrationBuckets = order
    .filter((b) => testByBucket.has(b))
    .map((b) => {
      const x = testByBucket.get(b);
      return {
        bucket: `${b} mcap`,
        n: x.n,
        predictedPct: Math.round((x.predSum / x.n) * 1000) / 1000,
        actualPct: Math.round((x.actualSum / x.n) * 1000) / 1000,
      };
    });

  const res = {
    nEvaluated: test.length,
    brierScore: Math.round(brier * 10000) / 10000,
    naiveBrierScore: Math.round(naive * 10000) / 10000,
    brierSkillScore: Math.round(bss * 10000) / 10000,
    calibrationBuckets,
  };
  console.log("[CROWD] Out-of-sample result:", res);
  return res;
}

// =========================================================================
// LAYER 1: WHALE SELL WALLS (~120-140 real Solana tokens)
// =========================================================================
async function gatherCandidateTokens() {
  const map = new Map(); // mint -> cohort
  const add = (mint, cohort) => {
    if (mint && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) && !map.has(mint)) {
      map.set(mint, cohort);
    }
  };

  // 1. Mid-caps & major Solana memecoins
  for (const m of [
    "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", // FARTCOIN
    "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", // POPCAT
    "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF
    "2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump", // PNUT
    "CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump", // GOAT
    "ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY", // MOODENG
    "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5",  // MEW
    "HeLp6NuQkmYB4pYWo2zYs22mESHXPQYzXbB8n4V98jwC", // AI16Z
    "61V8vBaqAGMpgDQi4JcAwo1dmBGHsyhzodcPqnEVpump", // ARC
    "Grass7B4RdKfBCjTKgSqnXkqjwiGvQyFbuSCUJr3XXjs", // GRASS
    "ukHH6c7mMyiWCf1b9pnWe25TSpkDDt3H5pQZgZ74J82",  // BOME
    "A8C3xuqscfmyLrte3VmTqrAq8kgMASius9AFNANwpump", // FWOG
    "Df6yfrKC8kZE3KNkrHERKzAetSxbrWeniQfyJY4Jpump", // CHILLGUY
    "GJAFwWjJ3vnTsrQVabjBVK2TYB1YtRCQXRDfDgUnpump", // ACT
    "5z3EqYQo9HiCEs3R84RCDMu2n7anpDMxRhdK8PSWmrRC", // PONKE
  ]) {
    add(m, "midcap");
  }

  // 2. CoinGecko trending & top pools on Solana (pages 1-4 = up to 120 pools, 6 credits)
  for (const page of [1, 2, 3, 4]) {
    const tr = await cg(`/onchain/networks/solana/trending_pools?page=${page}`, "bt_trending");
    for (const p of tr?.data ?? []) {
      const baseId = p?.relationships?.base_token?.data?.id || "";
      if (baseId.startsWith("solana_")) add(baseId.slice(7), "trending");
    }
  }
  for (const page of [1, 2, 3]) {
    const tp = await cg(`/onchain/networks/solana/pools?page=${page}`, "bt_top_pools");
    for (const p of tp?.data ?? []) {
      const baseId = p?.relationships?.base_token?.data?.id || "";
      if (baseId.startsWith("solana_")) add(baseId.slice(7), "midcap");
    }
  }

  // 3. KOL-shilled tokens from HitShit token_stats (active, >=2 KOLs)
  const kolToks = await supaGet(
    "token_stats?kols=gte.2&select=ca,kols,last_shill&order=last_shill.desc&limit=180",
  ).catch(() => []);
  for (const r of kolToks) add(r.ca, "kol_shilled");

  // 4. Pump.fun graduates from POD (18h-7d old, survived enough to have real volume)
  const cutoffIso = new Date(Date.now() - 18 * 3600 * 1000).toISOString();
  const grads = await supaGet(
    `pod_graduations?pool=not.is.null&graduated_at=lt.${encodeURIComponent(cutoffIso)}&ret_1h=gt.-0.5&select=mint,pool,graduated_at&order=graduated_at.desc&limit=160`,
  ).catch(() => []);
  for (const g of grads) add(g.mint, "pumpfun_grad");

  return [...map.entries()].map(([mint, cohort]) => ({ mint, cohort }));
}

function measureSellVolShare(sells, wallPrices, bandPct) {
  let totalVol = 0;
  let nearVol = 0;
  for (const s of sells) {
    totalVol += s.vol;
    for (const wp of wallPrices) {
      if (Math.abs(s.price - wp) / wp <= bandPct) {
        nearVol += s.vol;
        break;
      }
    }
  }
  return totalVol > 0 ? nearVol / totalVol : 0;
}

function measureWallReversals(candlesAfterT, wallPrices, startPrice) {
  let touched = 0;
  let reversed = 0;
  const aboveWalls = wallPrices.filter((wp) => wp > startPrice * 1.03);
  for (const wp of aboveWalls) {
    let hitIdx = -1;
    for (let i = 0; i < candlesAfterT.length; i++) {
      if (candlesAfterT[i][2] >= wp * 0.95) {
        hitIdx = i;
        break;
      }
    }
    if (hitIdx < 0) continue;
    touched++;
    // Check if price stalled/reversed within the hit bar or next 3 bars (-8% below wall without closing +12% above)
    const window = candlesAfterT.slice(hitIdx, Math.min(candlesAfterT.length, hitIdx + 4));
    const brokeAbove = window.some((c) => c[4] >= wp * 1.12);
    const pulledBack = window.some((c) => c[3] <= wp * 0.92 || c[4] <= wp * 0.94);
    if (pulledBack && !brokeAbove) reversed++;
  }
  return { touched, reversed };
}

async function runWhaleBacktest(runId) {
  const candidates = await gatherCandidateTokens();
  console.log(`[WHALE] Gathered ${candidates.length} candidate Solana tokens. Target evaluated: ${TARGET_TOKENS}`);

  // Pre-load existing cached wallet habits from Supabase into memory
  const walletCache = new Map();
  const cachedHabits = await supaGet(
    "wump_wallet_habits?select=wallet,total_tokens,n_evaluated,n_closed,n_wins,med_exit_mult,tp_med_mult,tp_p25,tp_p75,win_rate,rides_to_zero_rate&limit=2000",
  ).catch(() => []);
  for (const r of cachedHabits) walletCache.set(r.wallet, r);

  // Compute current population prior from cache
  const priorVals = [...walletCache.values()]
    .filter((r) => Number(r.n_wins) >= 3 && r.tp_med_mult != null)
    .map((r) => Number(r.tp_med_mult))
    .filter((v) => v >= 1.05 && v <= 20)
    .sort((a, b) => a - b);
  const popPrior = priorVals.length >= 15 ? percentile(priorVals, 0.5) : DEFAULT_POPULATION_PRIOR_MULT;

  const evaluatedRows = [];
  const pendingHabitUpserts = [];
  const nowSec = Math.floor(Date.now() / 1000);
  const walletExpIso = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  const nowIso = new Date().toISOString();

  for (let i = 0; i < candidates.length && evaluatedRows.length < TARGET_TOKENS; i++) {
    const { mint, cohort } = candidates[i];
    try {
      const [tokRes, thRes] = await Promise.all([
        cg(`/onchain/networks/solana/tokens/${mint}?include=top_pools`, "bt_token"),
        cg(`/onchain/networks/solana/tokens/${mint}/top_holders?holders=40&include_pnl_details=true`, "bt_holders"),
      ]);

      const tAttrs = tokRes?.data?.attributes;
      const pools = (tokRes?.included || []).filter((x) => x.type === "pool");
      pools.sort((a, b) => Number(b.attributes?.reserve_in_usd || 0) - Number(a.attributes?.reserve_in_usd || 0));
      const pool = pools[0]?.attributes?.address;
      const liqUsd = Number(pools[0]?.attributes?.reserve_in_usd || tAttrs?.total_reserve_in_usd || 0);
      const priceNow = Number(tAttrs?.price_usd || 0);
      if (!pool || !(priceNow > 0)) continue;

      let rawHolders = (thRes?.data?.attributes?.holders || [])
        .filter((h) => Number(h.average_buy_price_usd || 0) > 0 && Number(h.value || 0) > 0)
        .map((h) => ({
          rank: Number(h.rank || 1),
          wallet: h.address,
          label: h.label || null,
          source: "top_holders",
          balance: Number(h.amount || 0),
          supplyPct: Number(h.percentage || 0),
          valueUsd: Number(h.value || 0),
          avgBuyPriceUsd: Number(h.average_buy_price_usd),
          unrealizedPnlPct: null,
        }));

      // Supplement mid-caps with top_traders if < 4 holders
      if (rawHolders.length < 4) {
        const trRes = await cg(
          `/onchain/networks/solana/tokens/${mint}/top_traders?traders=50&sort=unrealized_pnl_usd_desc`,
          "bt_traders",
        );
        const totalSup = Number(tAttrs?.normalized_total_supply || 1e9);
        const seen = new Set(rawHolders.map((h) => h.wallet));
        for (const tr of trRes?.data?.attributes?.traders || []) {
          const bal = Number(tr.token_balance || 0);
          const avgBuy = Number(tr.average_buy_price_usd || 0);
          if (!tr.address || seen.has(tr.address) || !(bal > 0) || !(avgBuy > 0)) continue;
          seen.add(tr.address);
          rawHolders.push({
            rank: rawHolders.length + 1,
            wallet: tr.address,
            label: tr.label || null,
            source: "top_traders",
            balance: bal,
            supplyPct: (bal / totalSup) * 100,
            valueUsd: bal * priceNow,
            avgBuyPriceUsd: avgBuy,
            unrealizedPnlPct: null,
          });
        }
      }

      if (rawHolders.length < 3) continue;

      // Fetch hourly OHLCV (up to 7 days)
      const ohlcvRes = await cg(
        `/onchain/networks/solana/pools/${pool}/ohlcv/hour?aggregate=1&limit=168`,
        "bt_ohlcv",
      );
      const bars = [...(ohlcvRes?.data?.attributes?.ohlcv_list || [])]
        .filter((c) => Array.isArray(c) && c.length >= 6 && c[4] > 0)
        .sort((a, b) => a[0] - b[0]);
      if (bars.length < 12) continue;

      // Freeze time T = midpoint of available bars (so we have real post-T trading window)
      const midIdx = Math.floor(bars.length * 0.45);
      const tFreezeSec = bars[midIdx][0];
      const priceAtT = bars[midIdx][4];
      const barsAfterT = bars.slice(midIdx + 1);
      if (barsAfterT.length < 6 || nowSec - tFreezeSec < 6 * 3600) continue;

      // Fetch post-T sell trades from CoinGecko pool trades/range (1 credit)
      const tradesRes = await cg(
        `/onchain/networks/solana/pools/${pool}/trades/range?from=${tFreezeSec}&to=${nowSec}`,
        "bt_trades_range",
      );
      const sells = (tradesRes?.data || [])
        .map((d) => d.attributes)
        .filter(
          (a) =>
            a &&
            a.kind === "sell" &&
            !a.is_anomalous &&
            Number(a.volume_in_usd || 0) > 0 &&
            Number(a.price_from_in_usd || 0) > 0,
        )
        .map((a) => ({
          price: Number(a.price_from_in_usd),
          vol: Number(a.volume_in_usd),
        }));
      if (sells.length < 10) continue;

      // Profile top 10 holders (using 7d cache heavily!)
      const topHolders = rawHolders.sort((a, b) => b.valueUsd - a.valueUsd).slice(0, 10);
      const toFetch = topHolders.filter((h) => !walletCache.has(h.wallet));
      const fetched = await Promise.all(
        toFetch.map(async (h) => {
          const pnl = await cg(
            `/onchain/wallets/${h.wallet}/pnl?networks=solana&sort=total_buy_usd_desc&per_page=100`,
            "bt_wallet_pnl",
          );
          const attrs = pnl?.data?.attributes;
          const habit = computeWalletHabit(
            h.wallet,
            attrs?.token_stats || [],
            Number(attrs?.total_tokens || 0),
            mint,
            popPrior,
          );
          const dbRow = {
            wallet: habit.wallet,
            total_tokens: habit.totalTokens,
            n_evaluated: habit.nEvaluated,
            n_closed: habit.nClosed,
            n_wins: habit.nWins,
            med_exit_mult: habit.medExitMult,
            tp_med_mult: habit.tpMedMult,
            tp_p25: habit.tpP25,
            tp_p75: habit.tpP75,
            win_rate: habit.winRate,
            rides_to_zero_rate: habit.ridesToZeroRate,
            updated_at: nowIso,
            expires_at: walletExpIso,
          };
          walletCache.set(h.wallet, dbRow);
          pendingHabitUpserts.push(dbRow);
          return habit;
        }),
      );
      void fetched;

      // Project & cluster sell walls at freeze price priceAtT
      const holderInputs = topHolders.map((h) => {
        const r = walletCache.get(h.wallet);
        const { effectiveMult, usedPrior } = shrinkHabitMultiple(
          r?.tp_med_mult != null ? Number(r.tp_med_mult) : null,
          Number(r?.n_wins || 0),
          r?.med_exit_mult != null ? Number(r.med_exit_mult) : null,
          Number(r?.n_closed || 0),
          popPrior,
        );
        return {
          ...h,
          habit: {
            wallet: h.wallet,
            totalTokens: Number(r?.total_tokens || 0),
            nEvaluated: Number(r?.n_evaluated || 0),
            nClosed: Number(r?.n_closed || 0),
            nWins: Number(r?.n_wins || 0),
            medExitMult: r?.med_exit_mult != null ? Number(r.med_exit_mult) : null,
            tpMedMult: r?.tp_med_mult != null ? Number(r.tp_med_mult) : null,
            tpP25: r?.tp_p25 != null ? Number(r.tp_p25) : null,
            tpP75: r?.tp_p75 != null ? Number(r.tp_p75) : null,
            effectiveMult,
            usedPrior,
            winRate: r?.win_rate != null ? Number(r.win_rate) : null,
            ridesToZeroRate: r?.rides_to_zero_rate != null ? Number(r.rides_to_zero_rate) : null,
          },
        };
      });

      const projections = projectWhales(holderInputs, priceAtT);
      const { walls } = clusterSellWalls(projections, priceAtT, liqUsd, 5);
      if (!walls.length) continue;

      const wallPrices = walls.map((w) => w.centerPriceUsd);
      const sellPrices = sells.map((s) => s.price);
      const minP = Math.min(...sellPrices);
      const maxP = Math.max(...sellPrices);
      if (!(maxP > minP * 1.12)) continue;

      // Apples-to-apples: evaluate predicted walls that fall within the realized post-T trade range
      // against the EXACT same number of random walls drawn log-uniformly inside [minP, maxP].
      const inRangeWalls = wallPrices.filter((wp) => wp >= minP * 0.95 && wp <= maxP * 1.05);
      if (!inRangeWalls.length) continue;

      const predSellShare = measureSellVolShare(sells, inRangeWalls, BAND_PCT);

      const rng = mulberry32(hashStr(mint));
      let randSellShareSum = 0;
      let randTouchedSum = 0;
      let randReversedSum = 0;
      const nDraws = 20;

      const logMin = Math.log(minP);
      const logMax = Math.log(maxP);
      const maxBarH = Math.max(...barsAfterT.map((b) => b[2]));
      const logStart = Math.log(Math.max(minP, priceAtT * 1.03));
      const logTop = Math.log(Math.max(maxBarH, priceAtT * 1.1));
      const aboveWallsInRange = wallPrices.filter(
        (wp) => wp > priceAtT * 1.03 && wp <= maxBarH * 1.05,
      );

      for (let d = 0; d < nDraws; d++) {
        const randWalls = [];
        for (let k = 0; k < inRangeWalls.length; k++) {
          randWalls.push(Math.exp(logMin + rng() * (logMax - logMin)));
        }
        randSellShareSum += measureSellVolShare(sells, randWalls, BAND_PCT);

        if (aboveWallsInRange.length > 0 && logTop > logStart) {
          const randAbove = [];
          for (let k = 0; k < aboveWallsInRange.length; k++) {
            randAbove.push(Math.exp(logStart + rng() * (logTop - logStart)));
          }
          const rr = measureWallReversals(barsAfterT, randAbove, priceAtT);
          randTouchedSum += rr.touched;
          randReversedSum += rr.reversed;
        }
      }

      const randSellShare = randSellShareSum / nDraws;
      const predRev = measureWallReversals(barsAfterT, aboveWallsInRange, priceAtT);
      const randRevRate = randTouchedSum > 0 ? randReversedSum / randTouchedSum : null;

      evaluatedRows.push({
        run_id: runId,
        category: "whale_wall",
        mint,
        symbol: (tAttrs?.symbol || mint.slice(0, 6)).trim(),
        cohort,
        t_freeze: new Date(tFreezeSec * 1000).toISOString(),
        metric_json: {
          wallsCount: inRangeWalls.length,
          totalWalls: walls.length,
          holdersUsed: projections.length,
          sellTrades: sells.length,
          predSellShare: Math.round(predSellShare * 10000) / 10000,
          randSellShare: Math.round(randSellShare * 10000) / 10000,
          sellLift: randSellShare > 0 ? Math.round((predSellShare / randSellShare) * 100) / 100 : null,
          touchedCount: predRev.touched,
          reversedCount: predRev.reversed,
          touched: predRev.touched > 0,
          reversed: predRev.reversed > 0,
          randTouchedAvg: Math.round((randTouchedSum / nDraws) * 100) / 100,
          randReversedAvg: Math.round((randReversedSum / nDraws) * 100) / 100,
          randRevRate: randRevRate != null ? Math.round(randRevRate * 10000) / 10000 : null,
        },
      });

      if (evaluatedRows.length % 15 === 0) {
        console.log(
          `[WHALE] Evaluated ${evaluatedRows.length}/${TARGET_TOKENS} tokens (scanned ${i + 1}, credits this run: ${usage.credits})`,
        );
        if (pendingHabitUpserts.length) {
          await supaRpc("wump_ingest", {
            secret: INGEST_SECRET,
            tbl: "wump_wallet_habits",
            rows: pendingHabitUpserts.splice(0),
            conflict: "wallet",
          }).catch(() => {});
        }
        await flushUsage();
      }
    } catch (e) {
      if (String(e.message || "").includes("WUMP_CREDIT_CAP")) break;
    }
  }

  // Final upsert of habits + backtest rows
  if (pendingHabitUpserts.length) {
    await supaRpc("wump_ingest", {
      secret: INGEST_SECRET,
      tbl: "wump_wallet_habits",
      rows: pendingHabitUpserts.splice(0),
      conflict: "wallet",
    }).catch(() => {});
  }
  for (let i = 0; i < evaluatedRows.length; i += 50) {
    await supaRpc("wump_ingest", {
      secret: INGEST_SECRET,
      tbl: "wump_backtest_rows",
      rows: evaluatedRows.slice(i, i + 50),
      conflict: "run_id,category,mint",
    });
  }
  await flushUsage();

  // Aggregate whale-wall metrics + bootstrap 95% CIs
  const nTokens = evaluatedRows.length;
  const nWallsEvaluated = evaluatedRows.reduce((s, r) => s + r.metric_json.wallsCount, 0);
  const predSellAvg =
    evaluatedRows.reduce((s, r) => s + r.metric_json.predSellShare, 0) / Math.max(1, nTokens);
  const randSellAvg =
    evaluatedRows.reduce((s, r) => s + r.metric_json.randSellShare, 0) / Math.max(1, nTokens);
  const sellVolLift = randSellAvg > 0 ? predSellAvg / randSellAvg : 1;
  const sellVolLiftCi95 = bootstrapRatioCi95(
    evaluatedRows.map((r) => [r.metric_json.predSellShare, r.metric_json.randSellShare]),
  );

  const totalTouched = evaluatedRows.reduce((s, r) => s + r.metric_json.touchedCount, 0);
  const totalReversed = evaluatedRows.reduce((s, r) => s + r.metric_json.reversedCount, 0);
  const randTouchedTotal = evaluatedRows.reduce((s, r) => s + r.metric_json.randTouchedAvg, 0);
  const randReversedTotal = evaluatedRows.reduce((s, r) => s + r.metric_json.randReversedAvg, 0);
  const wallTouchRate = nWallsEvaluated > 0 ? totalTouched / nWallsEvaluated : 0;
  const wallReversalRate = totalTouched > 0 ? totalReversed / totalTouched : 0;
  const randomReversalRate = randTouchedTotal > 0 ? randReversedTotal / randTouchedTotal : 0;
  const reversalLift = randomReversalRate > 0 ? wallReversalRate / randomReversalRate : 1;

  const revPairs = evaluatedRows
    .filter((r) => r.metric_json.touchedCount > 0 && r.metric_json.randRevRate != null)
    .map((r) => [
      r.metric_json.reversedCount / r.metric_json.touchedCount,
      r.metric_json.randRevRate,
    ]);
  const reversalLiftCi95 = bootstrapRatioCi95(revPairs);

  const cohorts = {};
  for (const r of evaluatedRows) cohorts[r.cohort] = (cohorts[r.cohort] || 0) + 1;

  return {
    cohorts,
    whaleWalls: {
      nTokens,
      nWallsEvaluated,
      bandPct: BAND_PCT,
      predictedSellVolShare: Math.round(predSellAvg * 10000) / 10000,
      randomBaselineSellVolShare: Math.round(randSellAvg * 10000) / 10000,
      sellVolLift: Math.round(sellVolLift * 100) / 100,
      sellVolLiftCi95,
      wallTouchRate: Math.round(wallTouchRate * 10000) / 10000,
      wallReversalRate: Math.round(wallReversalRate * 10000) / 10000,
      randomReversalRate: Math.round(randomReversalRate * 10000) / 10000,
      reversalLift: Math.round(reversalLift * 100) / 100,
      reversalLiftCi95,
    },
  };
}

async function main() {
  const existingUsage = await supaGet("wump_usage?select=credits").catch(() => []);
  projectCreditsAtStart = existingUsage.reduce((s, r) => s + Number(r.credits || 0), 0);
  const runId = `bt-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}`;
  console.log(`Starting Wump backtest ${runId} (project credits so far: ${projectCreditsAtStart}/${CREDIT_CAP})`);

  const [kolWindows, crowdOdds] = await Promise.all([runKolBacktest(), runCrowdBacktest()]);
  const { cohorts, whaleWalls } = await runWhaleBacktest(runId);

  const summary = {
    runId,
    computedAt: new Date().toISOString(),
    sample: {
      totalTokens: whaleWalls.nTokens,
      whaleWallTokens: whaleWalls.nTokens,
      kolCallEvents: kolWindows.nEvents,
      crowdGraduations: crowdOdds.nEvaluated,
      cohorts,
    },
    whaleWalls,
    kolWindows,
    crowdOdds,
    caveats: [
      "Look-ahead leakage (whale habits & holder snapshot): CoinGecko's /top_holders reflects current holders (survivors who still hold today) rather than historical holder snapshots at freeze time T, and /wallets/{addr}/pnl aggregates lifetime closed trades without per-token close dates. We strictly exclude the evaluated token mint from each wallet's habit calculation, but residual look-ahead bias remains.",
      "Trade-range cap: CoinGecko's /pools/{pool}/trades/range returns up to 100 non-anomalous trades per page; for ultra-high-frequency tokens this samples the most recent segment of the post-T window rather than every swap.",
      "Exit-multiple proxy: average_sell_price_usd / average_buy_price_usd averages across partial laddered exits and ignores tokens transferred to secondary wallets before selling.",
      "KOL dump windows & crowd odds use strict chronological 60% train / 40% out-of-sample test splits with zero look-ahead leakage; KOL coverage reflects 493 public Telegram channels (X-only callers are not included).",
    ],
    attestation: null,
  };

  // Compute deterministic SHA-256 of summary payload for verifiable record
  const hashSha256 = crypto
    .createHash("sha256")
    .update(JSON.stringify({ runId: summary.runId, whaleWalls, kolWindows, crowdOdds }))
    .digest("hex");
  summary.attestation = null;

  await supaRpc("wump_ingest", {
    secret: INGEST_SECRET,
    tbl: "wump_backtest_summary",
    rows: [{ run_id: runId, computed_at: summary.computedAt, summary }],
    conflict: "run_id",
  });

  console.log("=== BACKTEST COMPLETE ===");
  console.log("Summary hash:", hashSha256);
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error("Backtest failed:", err);
  process.exit(1);
});
