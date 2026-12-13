#!/usr/bin/env node
// Warms real sample tokens and writes the 4 home-page samples into wump_kv['featured_samples']:
// a KOL-called token (K3 window), a fresh pump.fun graduate in the POD feed (C2 bucket), a mid-cap (JUP), a memecoin.
//   set -a; . <env>; set +a; node scripts/warm-samples.mjs
import { computeTokenReport } from "../src/lib/token-report.ts";
import { supaSelect, wumpIngest } from "../src/lib/db.ts";

async function main() {
  const since = (h) => encodeURIComponent(new Date(Date.now() - h * 3600 * 1000).toISOString());
  // recent shills -> tokens called by the most distinct KOLs in the last 3 days
  const shills = await supaSelect(`shills?ts=gt.${since(72)}&select=ca,channel&limit=3000`).catch(() => []);
  const byCa = new Map();
  for (const s of shills) {
    if (!byCa.has(s.ca)) byCa.set(s.ca, new Set());
    byCa.get(s.ca).add(s.channel);
  }
  const kolToks = [...byCa.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 3).map(([ca]) => ca);
  const grads = await supaSelect(
    `pod_graduations?launchpad=eq.pumpfun&p0=not.is.null&graduated_at=gt.${since(6)}&select=mint&order=graduated_at.desc&limit=3`,
  ).catch(() => []);

  const candidates = [
    ...kolToks.map((mint) => ({ mint, tag: "KOL called" })),
    ...grads.map((g) => ({ mint: g.mint, tag: "Fresh grad" })),
    { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", tag: "Mid-cap" }, // JUP
    { mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", tag: "Memecoin" }, // POPCAT
  ];

  const warmed = [];
  for (const c of candidates) {
    try {
      const m = await computeTokenReport(c.mint, { force: true, src: "warm" });
      if (!m) continue;
      console.log(
        `WARMED [${c.tag}] $${m.token.symbol} (${c.mint.slice(0, 8)}): callers=${m.kols.signals.length} crowd=${m.crowd.bucket ?? m.crowd.status} credits=${m.meta.creditsUsed} helius=${m.meta.heliusCalls} | ${m.verdict}`,
      );
      warmed.push({ ...c, report: m });
    } catch (e) {
      console.warn("Warm failed for", c.mint, e.message);
    }
  }

  const picked = [];
  const add = (w) => {
    if (w && !picked.some((p) => p.mint === w.mint)) picked.push({ mint: w.mint, tag: w.tag });
  };
  add(warmed.find((w) => w.tag === "KOL called" && w.report.kols.headline?.source === "kol"));
  add(warmed.find((w) => w.tag === "Fresh grad" && w.report.crowd.status === "ok"));
  add(warmed.find((w) => w.tag === "Mid-cap"));
  add(warmed.find((w) => w.tag === "Memecoin"));
  for (const w of warmed) if (picked.length < 4) add(w);

  if (picked.length) {
    await wumpIngest(
      "wump_kv",
      [{ k: "featured_samples", v: { samples: picked.slice(0, 4), updatedAt: new Date().toISOString() } }],
      "k",
    );
    console.log("Saved featured_samples:", picked.slice(0, 4));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
