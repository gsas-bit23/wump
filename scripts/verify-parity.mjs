// Parity checks for the ported research winners (run locally; needs the research snapshot, not shipped in the repo).
//   node scripts/verify-parity.mjs /workspace/wump-research
// 1) K3: replay the TEST split with src/lib/kol-window.ts and compare with results/kol_TEST.json (expect hit 0.568442).
// 2) C2: recompute crowd probabilities from cached research features with src/lib/crowd-model.ts (in-sample AUC sanity).
import fs from "node:fs";
import zlib from "node:zlib";
import crypto from "node:crypto";
import path from "node:path";
import { pooledHistogram, kolPeakWindow, windowHit } from "../src/lib/kol-window.ts";
import { crowdHeldProbability } from "../src/lib/crowd-model.ts";

const root = path.resolve(process.argv[2] ?? "/workspace/wump-research");
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
const meta = read("data/snapshot_meta.json");
const rows = read("data/kol_snapshot.json").sort((a, b) => a.ts - b.ts || a.id - b.id);
const byKol = new Map();
const pooled = [];
let pi = 0, n = 0, hits = 0;
let counts = pooledHistogram([]);
for (const r of rows) {
  let changed = false;
  while (pi < rows.length && rows[pi].ts <= r.ts - 86400) {
    const q = rows[pi++];
    pooled.push(q.ttp);
    changed = true;
    if (!byKol.has(q.ch)) byKol.set(q.ch, []);
    byKol.get(q.ch).push(q.ttp);
  }
  if (changed) counts = pooledHistogram(pooled);
  if (!(r.ts >= meta.kol.cut.test && r.ts < meta.kol.cut.confirm)) continue;
  const h = byKol.get(r.ch);
  if (!h || h.length < 10) continue;
  const w = kolPeakWindow(h, counts);
  n++;
  if (windowHit(w, r.ttp)) hits++;
}
const ref = read("results/kol_TEST.json").family.K3;
const kolOk = n === ref.nCalls && Math.abs(hits / n - ref.hitVariant) < 1e-12;
console.log(`K3 TEST replay via app src/lib/kol-window.ts: ${n} calls, hit ${(hits / n).toFixed(6)} | research ${ref.nCalls}, ${ref.hitVariant.toFixed(6)} -> ${kolOk ? "PARITY OK" : "MISMATCH"}`);

// Crowd: research cache layout cache/<kind>/<h[0:2]>/<h>.json.gz with h = sha1(key)[0:16] (see research lib/helius.mjs cachePath)
function cacheGet(kind, key) {
  const h = crypto.createHash("sha1").update(key).digest("hex").slice(0, 16);
  const p = path.join(root, "cache", kind, h.slice(0, 2), h + ".json.gz");
  return fs.existsSync(p) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(p)).toString()) : null;
}
const crowd = read("data/crowd_snapshot.json");
const ps = [], ys = [];
let withFeat = 0;
for (const g of crowd) {
  const cf = cacheGet("crowdfeat", `${g.mint}:${g.gt}:v1`);
  if (cf?.ok) withFeat++;
  const d = new Date(g.gt * 1000);
  const hr = d.getUTCHours() + d.getUTCMinutes() / 60;
  const f = {
    lttg: g.ttg_s != null ? Math.log1p(Math.max(0, g.ttg_s)) : null,
    lmcap: Math.log(Number(g.p0) * 1e9),
    mayhem: g.mayhem ? 1 : 0,
    hsin: Math.sin((2 * Math.PI * hr) / 24),
    hcos: Math.cos((2 * Math.PI * hr) / 24),
    ...(cf?.ok ? { nLargeBuyers: cf.nLargeBuyers, top10Share: cf.top10Share, creatorShare: cf.creatorShare, sniperShare: cf.sniperShare, bundleShare: cf.bundleShare, logLargeTx: cf.logLargeTx } : {}),
  };
  ps.push(crowdHeldProbability(f));
  ys.push(Number(g.ret_1h) > 0 ? 1 : 0);
}
const pos = ps.map((p, i) => [p, ys[i]]).sort((a, b) => a[0] - b[0]);
let rs = 0, np = 0;
pos.forEach(([, y], i) => { if (y) { rs += i + 1; np++; } });
const auc = (rs - (np * (np + 1)) / 2) / (np * (pos.length - np));
console.log(`C2 in-sample (production fit) via app src/lib/crowd-model.ts: ${crowd.length} grads (${withFeat} with cached on-chain features), mean p ${(ps.reduce((a, b) => a + b, 0) / ps.length).toFixed(4)}, base ${(np / ys.length).toFixed(4)}, AUC ${auc.toFixed(3)}`);
process.exit(kolOk ? 0 : 1);
