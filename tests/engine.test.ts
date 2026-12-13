import test from "node:test";
import assert from "node:assert/strict";
import { parseMintInput } from "../src/lib/parse-mint.ts";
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

test("buildVerdict uses only validated claims (K3 timing + C2 bucket)", () => {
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
  });
  assert.match(res.verdict, /^Big KOL's past calls usually peaked \S+–\S+ after posting/);
  assert.match(res.verdict, /Hold odds at graduation: LOW/);
  assert.doesNotMatch(res.verdict, /forecast|predict|will sell|sell zone|wall|whale|underwater|\+\d+% peak/i);
  const empty = buildVerdict({ kols: emptyKolSummary(), crowd: crowdHold({ status: "no_data" }) });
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
