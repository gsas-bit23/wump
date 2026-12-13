// C2 feature parity: recompute on-chain features for 5 research graduations with the APP's Helius path
// (src/lib/crowd-live.ts computeC2Features) and compare with the research feature cache.
//   set -a; . <env>; set +a; node scripts/verify-crowd-features.mjs /workspace/wump-research
// Cost: ~70 Helius credits per graduation, 0 CoinGecko.
import fs from "node:fs";
import zlib from "node:zlib";
import crypto from "node:crypto";
import path from "node:path";
import { computeC2Features } from "../src/lib/crowd-live.ts";

const root = path.resolve(process.argv[2] ?? "/workspace/wump-research");
const crowd = JSON.parse(fs.readFileSync(path.join(root, "data/crowd_snapshot.json"), "utf8"));
function cacheGet(kind, key) {
  const h = crypto.createHash("sha1").update(key).digest("hex").slice(0, 16);
  const p = path.join(root, "cache", kind, h.slice(0, 2), h + ".json.gz");
  return fs.existsSync(p) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(p)).toString()) : null;
}
const keys = ["nLargeBuyers", "top10Share", "creatorShare", "sniperShare", "bundleShare", "logLargeTx"];
let maxDiff = 0, n = 0;
const hc = {};
for (const g of crowd.filter((_, i) => i % 400 === 7).slice(0, 5)) {
  const ref = cacheGet("crowdfeat", `${g.mint}:${g.gt}:v1`);
  const inp = await computeC2Features(g.mint, { mint: g.mint, launchpad: "pumpfun", graduated_at: g.graduated_at, ttg_s: g.ttg_s, p0: g.p0, mayhem: g.mayhem, curve: g.curve, pool: g.pool }, hc);
  if (!ref || !inp) { console.log(g.mint, "missing", !ref ? "ref" : "app"); continue; }
  const d = Math.max(...keys.map((k) => Math.abs(inp.features[k] - ref[k])));
  maxDiff = Math.max(maxDiff, d);
  n++;
}
console.log(`C2 feature parity (app Helius path vs research cache) on ${n} graduations: max abs diff ${maxDiff} -> ${n === 5 && maxDiff < 1e-9 ? "PARITY OK" : "MISMATCH"} | Helius calls ${JSON.stringify(hc)}`);
