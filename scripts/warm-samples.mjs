#!/usr/bin/env node
// Picks and warms 5+ real verified sample tokens across categories:
// 1) mid-cap, 2) memecoins, 3) fresh pump.fun graduate (<48h), 4) recent KOL-shilled token
// Writes top 4 featured tokens into wump_kv ('featured_samples') so Home displays real live verdicts immediately.

import { computeSellMap } from "../src/lib/sell-map.ts";
import { supaSelect, wumpIngest } from "../src/lib/db.ts";

async function main() {
  // Find a fresh pump.fun graduate (<36h) with an active pool
  const freshCutoff = new Date(Date.now() - 36 * 3600 * 1000).toISOString();
  const grads = await supaSelect(
    `pod_graduations?graduated_at=gt.${encodeURIComponent(freshCutoff)}&pool=not.is.null&select=mint,symbol,graduated_at,ret_1h&order=graduated_at.desc&limit=15`,
  ).catch(() => []);

  // Find a heavily KOL-shilled recent token (last 7d, >=3 KOLs)
  const kolCutoff = new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString();
  const kolToks = await supaSelect(
    `token_stats?last_shill=gt.${encodeURIComponent(kolCutoff)}&kols=gte.3&select=ca,kols,shills,last_shill&order=kols.desc&limit=10`,
  ).catch(() => []);

  const candidates = [
    { mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", tag: "Mid-cap" }, // Fartcoin
    { mint: "2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump", tag: "Memecoin" }, // PNUT
    { mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", tag: "Memecoin" }, // POPCAT
    ...(kolToks.slice(0, 3).map((k) => ({ mint: k.ca, tag: "KOL shilled" }))),
    ...(grads.slice(0, 3).map((g) => ({ mint: g.mint, tag: "Fresh grad" }))),
  ];

  const warmed = [];
  for (const c of candidates) {
    try {
      const m = await computeSellMap(c.mint, { force: true, src: "warm" });
      if (!m) continue;
      console.log(
        `WARMED [${c.tag}] $${m.token.symbol} (${c.mint.slice(0, 8)}): whales=${m.whales.analyzedCount} walls=${m.whales.walls.length} kols7d=${m.kols.recent7dCalls} crowd=${m.crowd.applicable} credits=${m.meta.creditsUsed} | ${m.verdict}`,
      );
      warmed.push({ ...c, map: m });
    } catch (e) {
      console.warn("Warm failed for", c.mint, e.message);
    }
  }

  // Select best 4 distinct featured tokens for the home page:
  // 1 Mid-cap, 1 Memecoin, 1 KOL-shilled (with whales+kols), 1 Fresh grad (with crowd.applicable + whales)
  const pickBy = (pred) => warmed.find(pred);
  const picked = [];
  const used = new Set();
  const tryAdd = (item) => {
    if (item && !used.has(item.mint)) {
      used.add(item.mint);
      picked.push({ mint: item.mint, tag: item.tag });
    }
  };

  tryAdd(pickBy((w) => w.tag === "Mid-cap" && w.map.whales.walls.length > 0));
  tryAdd(pickBy((w) => w.tag === "KOL shilled" && w.map.whales.walls.length > 0 && w.map.kols.recent7dCalls > 0));
  tryAdd(pickBy((w) => w.tag === "Fresh grad" && w.map.crowd.applicable && w.map.whales.walls.length > 0));
  tryAdd(pickBy((w) => w.tag === "Memecoin" && w.map.whales.walls.length > 0));

  for (const w of warmed) {
    if (picked.length >= 4) break;
    if (w.map.whales.walls.length > 0) tryAdd(w);
  }

  if (picked.length) {
    await wumpIngest(
      "wump_kv",
      [{ k: "featured_samples", v: { samples: picked, updatedAt: new Date().toISOString() } }],
      "k",
    );
    console.log("Saved featured_samples:", picked);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
