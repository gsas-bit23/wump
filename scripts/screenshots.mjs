#!/usr/bin/env node
// Captures real desktop + mobile screenshots (Playwright Chromium) against a running local production server
// and asserts: 0 console errors, 0 page errors, 0 mobile horizontal overflow, visible "Data by Coingecko API".
// Scrolls each page top→bottom first so in-view reveal animations have played before the full-page capture.
// Usage: node scripts/screenshots.mjs <kolMint> <gradMint>
//   env: WUMP_TEST_URL (default http://127.0.0.1:3099), PW_MODULE (path to playwright / playwright-core), CHROME_PATH,
//        SHOTS (optional comma list of output-name prefixes to capture, e.g. SHOTS=track-)

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_MODULE || "playwright-core");

const BASE = process.env.WUMP_TEST_URL || "http://127.0.0.1:3099";
const KOL = process.argv[2] || "GW7rmNW8sKYTAcdDGLjKKo3g5dx94VZCLmcK9wfQ3pix";
const GRAD = process.argv[3] || "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const OUT_DIR = path.resolve(process.cwd(), "docs/screenshots");
fs.mkdirSync(OUT_DIR, { recursive: true });

async function playThrough(page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  const vh = await page.evaluate(() => innerHeight);
  for (let y = 0; y < h; y += Math.round(vh * 0.6)) {
    await page.evaluate((yy) => window.scrollTo(0, yy), y);
    await page.waitForTimeout(160);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(900);
}

const ONLY = process.env.SHOTS ? process.env.SHOTS.split(",").filter(Boolean) : null;
const wanted = (outFile) => !ONLY || ONLY.some((o) => outFile.startsWith(o));

let failures = 0;
async function shot(context, urlPath, outFile, { fullPage = true, scrollY = 0, waitMs = 2600 } = {}) {
  if (!wanted(outFile)) return;
  const page = await context.newPage();
  const errs = [];
  page.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(`${BASE}${urlPath}`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.waitForTimeout(waitMs);
  if (fullPage) await playThrough(page);
  if (scrollY) {
    await page.evaluate((y) => window.scrollTo(0, y), scrollY);
    await page.waitForTimeout(1800);
  }
  const m = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
    cg: document.body.innerText.includes("Data by Coingecko API"),
  }));
  await page.screenshot({ path: path.join(OUT_DIR, outFile), fullPage });
  await page.close();
  const overflow = m.sw > m.iw + 1;
  const bad = errs.length > 0 || overflow || !m.cg;
  if (bad) failures++;
  console.log(`[SHOT] ${bad ? "FAIL" : "ok"} ${outFile} (${urlPath}) cg=${m.cg} overflow=${overflow} errors=${errs.length}`);
  if (errs.length) console.error("  ", errs.slice(0, 3));
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader"],
});
const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

// Landing: viewport-sized hero + a mid-story frame (the story is scroll-driven, a full-page capture would be mostly pinned space)
await shot(desktop, "/", "landing-desktop.png", { fullPage: false, waitMs: 4200 });
await shot(desktop, "/", "home-desktop.png", { fullPage: false, waitMs: 4200 });
await shot(desktop, "/", "landing-story-desktop.png", { fullPage: false, scrollY: 2900 });
await shot(mobile, "/", "landing-mobile.png", { fullPage: false, waitMs: 3500 });
await shot(mobile, "/", "home-mobile.png", { fullPage: false, waitMs: 3500 });

await shot(desktop, `/t/${KOL}`, "token-desktop.png");
await shot(mobile, `/t/${KOL}`, "token-mobile.png");
await shot(desktop, `/t/${GRAD}`, "token-grad-desktop.png");
await shot(mobile, `/t/${GRAD}`, "token-grad-mobile.png");
await shot(desktop, "/track", "track-desktop.png");
await shot(mobile, "/track", "track-mobile.png");
await shot(desktop, "/accuracy", "accuracy-desktop.png");
await shot(mobile, "/accuracy", "accuracy-mobile.png");
await shot(desktop, "/docs", "docs-desktop.png");
await shot(mobile, "/docs", "docs-mobile.png");

// Share card (OG image, 1200×630)
if (wanted("share-card.png")) {
  const page = await desktop.newPage();
  const r = await page.goto(`${BASE}/t/${KOL}/opengraph-image`, { timeout: 60_000 });
  fs.writeFileSync(path.join(OUT_DIR, "share-card.png"), await r.body());
  console.log(`[SHOT] ok share-card.png status=${r.status()}`);
  await page.close();
}

await browser.close();
if (failures) {
  console.error(`${failures} screenshot check(s) failed`);
  process.exit(1);
}
