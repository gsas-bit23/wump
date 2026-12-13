// Builds src/data/method-results.json from the pre-registered research results (wump-research/results/*.json)
// containing only the validated shipped features (K3 caller timing windows + C2 graduation hold odds).
// Full research protocol docs remain under docs/research/.
//   node scripts/build-method-results.mjs /workspace/wump-research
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
const kT = rd("kol_TEST.json");
const kC = rd("kol_CONFIRM.json");
const cT = rd("crowd_TEST.json");
const cC = rd("crowd_CONFIRM.json");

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

// Display buckets (crowd.ts HOLD_LOW_BELOW / HOLD_HIGH_FROM) evaluated on CONFIRM deciles by mean prediction
const LOW = 0.18;
const HIGH = 0.4;
const buckets = { low: { n: 0, held: 0 }, medium: { n: 0, held: 0 }, high: { n: 0, held: 0 } };
for (const d of cC.C2.calibration) {
  const b = d.pred < LOW ? "low" : d.pred < HIGH ? "medium" : "high";
  buckets[b].n += d.n;
  buckets[b].held += Math.round(d.obs * d.n);
}

const out = {
  generatedBy: "scripts/build-method-results.mjs",
  source: {
    repo: "wump-research (local git)",
    head: git("rev-parse", "--short", "HEAD"),
    prereg: { commit: S.prereg_commit, at: git("show", "-s", "--format=%cI", S.prereg_commit) },
    freeze: { commit: S.freeze_commit, at: git("show", "-s", "--format=%cI", S.freeze_commit) },
    files: Object.fromEntries(
      ["SUMMARY.json", "kol_TEST.json", "kol_CONFIRM.json", "crowd_TEST.json", "crowd_CONFIRM.json"].map((f) => [
        f,
        sha(f).slice(0, 16),
      ]),
    ),
  },
  verdict: { kol: "WIN (K3)", crowd: "WIN (C2)" },
  kol: {
    data: "HitShit public Telegram KOL calls: 19,124 calls by 430 KOLs; target = minutes from call to the 24 h price peak (CoinGecko OHLCV)",
    test: kolRow("K3", kT.family.K3),
    confirm: kolRow("K3", kC.K3),
    peakSize: { test: kT.peak, confirm: kC.peak },
    n0: 20,
    minHistory: 10,
  },
  crowd: {
    data: "POD pump.fun graduations (Dec 5–13 2026); label = CoinGecko price 1 h after graduation > graduation price",
    splits: cT.n,
    test: crowdRow("C2", cT.family.C2),
    confirm: crowdRow("C2", cC.C2),
    calibrationConfirm: cC.C2.calibration,
    displayBuckets: {
      lowBelow: LOW,
      highFrom: HIGH,
      confirmObserved: Object.fromEntries(
        Object.entries(buckets).map(([k, v]) => [k, { n: v.n, held: v.held, rate: v.held / v.n }]),
      ),
    },
  },
};

fs.writeFileSync(path.join(app, "src/data/method-results.json"), JSON.stringify(out, null, 1) + "\n");
fs.mkdirSync(path.join(app, "docs/research"), { recursive: true });
for (const f of ["PREREG.md", "FREEZE.md", "FREEZE.json", "HANDOVER.md"]) {
  fs.copyFileSync(path.join(root, f), path.join(app, "docs/research", f));
}
const mr = path.join(path.dirname(root), "wump-notes", "METHOD-RESULTS.md");
if (fs.existsSync(mr)) fs.copyFileSync(mr, path.join(app, "docs/research", "METHOD-RESULTS.md"));
console.log(
  "wrote src/data/method-results.json (K3 + C2 only); synced docs/research/",
  JSON.stringify(out.crowd.displayBuckets.confirmObserved),
);
