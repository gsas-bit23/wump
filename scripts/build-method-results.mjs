// Builds src/data/method-results.json from the pre-registered research results (wump-research/results/*.json)
// and copies the protocol docs into docs/research/. Every number on /accuracy comes from this file.
//   node scripts/build-method-results.mjs /workspace/wump-research
// Optional (env SUPABASE_URL + SUPABASE_ANON_KEY): embeds the published first-round backtest (latest wump_backtest_summary row) as history.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const root = path.resolve(process.argv[2] ?? "/workspace/wump-research");
const app = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const rd = (f) => JSON.parse(fs.readFileSync(path.join(root, "results", f), "utf8"));
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(path.join(root, "results", f))).digest("hex");
const git = (...a) => {
  try {
    return execFileSync("git", ["-C", root, ...a], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
};

const S = rd("SUMMARY.json");
const wT = rd("whale_TEST.json");
const wC = rd("whale_CONFIRM.json");
const kT = rd("kol_TEST.json");
const kC = rd("kol_CONFIRM.json");
const cT = rd("crowd_TEST.json");
const cC = rd("crowd_CONFIRM.json");
const post = rd("descriptive_posthoc.json");

const WHALE_LABEL = {
  V0: "V0 breakeven (cost basis)",
  V1a: "V1a habit × cost, ±5%",
  V1b: "V1b habit × cost, ±10%",
  V1c: "V1c habit × cost, ±20%",
  V1d: "V1d habit × cost, adaptive band",
  V2: "V2 first-buy multiple",
  V4s: "V4s supply-weighted",
  V4c: "V4c consistency-weighted",
  V5: "V5 exclusions (CEX/program/dev/bundler)",
  V6: "V6 full (density + V4c + V5)",
  V7: "V7 time windows (hold-time habit)",
};

const whaleRows = Object.entries(WHALE_LABEL).map(([id, label]) => {
  const v = wT.variants[id];
  return {
    id,
    label,
    n: v.n,
    capture: v.meanCapture,
    random: v.meanB1,
    lift: v.lift,
    ci95: v.ci95,
    p: v.pRand,
    pHolm: v.pHolm,
    b2Lift: v.b2?.lift ?? null,
    pass: Boolean(v.passTEST),
    densityWeighted: id === "V6",
  };
});
const ppop = wT.controls.Ppop;

const kolRow = (id, v) => ({
  id,
  nCalls: v.nCalls,
  nKols: v.nKols,
  hit: v.hitVariant,
  hitPooled: v.hitPooled,
  hitRandom: v.hitRandom,
  lift: v.liftVsPooled,
  ci95: v.ci95,
  p: v.p,
  pHolm: v.pHolm ?? null,
  liftVsRandom: v.liftVsRandom,
  medianWindowMin: v.medianWindowMin ?? null,
});
const crowdRow = (id, v) => ({
  id,
  n: v.n,
  brier: v.brier,
  brierBase: v.brierBase,
  bss: v.bss,
  ci95: v.ci95,
  p: v.p,
  pHolm: v.pHolm ?? null,
  auc: v.auc,
  baseRateTrain: v.baseRateTrain,
  testRate: v.testRate,
});

// display buckets (crowd.ts HOLD_LOW_BELOW / HOLD_HIGH_FROM) evaluated on CONFIRM deciles by mean prediction
const LOW = 0.18, HIGH = 0.4;
const buckets = { low: { n: 0, held: 0 }, medium: { n: 0, held: 0 }, high: { n: 0, held: 0 } };
for (const d of cC.C2.calibration) {
  const b = d.pred < LOW ? "low" : d.pred < HIGH ? "medium" : "high";
  buckets[b].n += d.n;
  buckets[b].held += Math.round(d.obs * d.n);
}

let firstRound = null;
if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY) {
  const r = await fetch(
    `${process.env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/wump_backtest_summary?select=run_id,summary,computed_at&order=computed_at.desc&limit=1`,
    { headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: `Bearer ${process.env.SUPABASE_ANON_KEY}` } },
  );
  const rows = r.ok ? await r.json() : [];
  const s = rows[0]?.summary;
  if (s) {
    firstRound = {
      runId: s.runId,
      computedAt: s.computedAt,
      whale: { nTokens: s.whaleWalls.nTokens, bandPct: s.whaleWalls.bandPct, share: s.whaleWalls.predictedSellVolShare, random: s.whaleWalls.randomBaselineSellVolShare, lift: s.whaleWalls.sellVolLift, ci95: s.whaleWalls.sellVolLiftCi95 },
      kol: { nEvents: s.kolWindows.nEvents, hit: s.kolWindows.kolWindowHitRate, baseline: s.kolWindows.globalMedianHitRate, lift: s.kolWindows.lift, ci95: s.kolWindows.liftCi95 },
      crowd: { n: s.crowdOdds.nEvaluated, brier: s.crowdOdds.brierScore, naive: s.crowdOdds.naiveBrierScore, bss: s.crowdOdds.brierSkillScore },
    };
  }
}

const out = {
  generatedBy: "scripts/build-method-results.mjs",
  source: {
    repo: "wump-research (local git)",
    head: git("rev-parse", "--short", "HEAD"),
    prereg: { commit: S.prereg_commit, at: git("show", "-s", "--format=%cI", S.prereg_commit) },
    freeze: { commit: S.freeze_commit, at: git("show", "-s", "--format=%cI", S.freeze_commit) },
    files: Object.fromEntries(
      ["SUMMARY.json", "whale_TEST.json", "whale_CONFIRM.json", "kol_TEST.json", "kol_CONFIRM.json", "crowd_TEST.json", "crowd_CONFIRM.json", "descriptive_posthoc.json"].map((f) => [f, sha(f).slice(0, 16)]),
    ),
  },
  verdict: { whalePrice: "NO WIN", whaleTiming: "passes rule, fails frozen qualifier (not ported)", kol: "WIN (K3)", crowd: "WIN (C2)" },
  whale: {
    universe: "5,500 random pump.fun → PumpSwap graduations, Oct 1 – Nov 27 2026; snapshot T0 = graduation + 24 h (75%) or + 72 h (25%); active at T0",
    splits: { dev: 409, test: wT.loadStats.ok, confirm: wC.loadStats.ok },
    frozenParams: wT.frozenParams,
    test: whaleRows,
    controlPpop: { n: ppop.n, lift: ppop.lift, ci95: ppop.ci95, p: ppop.pRand },
    habitVsPpop: { V1d: wT.variants.V1d.vsPpop, V2: wT.variants.V2.vsPpop },
    v7: {
      test: { n: wT.variants.V7.n, capture: wT.variants.V7.meanCapture, random: wT.variants.V7.meanB1, lift: wT.variants.V7.lift, ci95: wT.variants.V7.ci95, pHolm: wT.variants.V7.pHolm },
      testVsNow: { captureNow: S.whale.V7_pNow_test.meanPNow, ratio: S.whale.V7_pNow_test.ratio.ratio, ci95: S.whale.V7_pNow_test.ratio.ci95 },
      confirm: { n: S.whale.confirm.n, lift: S.whale.confirm.lift, ci95: S.whale.confirm.ci95, p: S.whale.confirm.pRand, captureNow: S.whale.confirm.pNow.meanPNow, ratioVsNow: S.whale.confirm.pNow.ratio.ratio, ratioVsNowCi95: S.whale.confirm.pNow.ratio.ci95 },
    },
    segments: wT.variants.V1d.segments,
    descriptive: post,
  },
  kol: {
    data: "HitShit public Telegram KOL calls: 19,124 calls by 430 KOLs; target = minutes from call to the 24 h price peak",
    test: ["K1", "K2", "K3"].map((k) => kolRow(k, kT.family[k])),
    confirm: kolRow("K3", kC.K3),
    peakSize: { test: kT.peak, confirm: kC.peak },
    n0: 20,
    minHistory: 10,
  },
  crowd: {
    data: "POD pump.fun graduations (Dec 5–13 2026), label = price 1 h after graduation > graduation price",
    splits: cT.n,
    test: ["C1", "C2"].map((k) => crowdRow(k, cT.family[k])),
    confirm: crowdRow("C2", cC.C2),
    calibrationConfirm: cC.C2.calibration,
    displayBuckets: {
      lowBelow: LOW,
      highFrom: HIGH,
      confirmObserved: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, { n: v.n, held: v.held, rate: v.held / v.n }])),
    },
  },
  firstRound,
};

fs.writeFileSync(path.join(app, "src/data/method-results.json"), JSON.stringify(out, null, 1) + "\n");
fs.mkdirSync(path.join(app, "docs/research"), { recursive: true });
for (const f of ["PREREG.md", "FREEZE.md", "FREEZE.json", "HANDOVER.md"]) fs.copyFileSync(path.join(root, f), path.join(app, "docs/research", f));
const mr = path.join(path.dirname(root), "wump-notes", "METHOD-RESULTS.md");
if (fs.existsSync(mr)) fs.copyFileSync(mr, path.join(app, "docs/research", "METHOD-RESULTS.md"));
console.log("wrote src/data/method-results.json; copied PREREG/FREEZE/HANDOVER to docs/research/", JSON.stringify(out.crowd.displayBuckets.confirmObserved));
