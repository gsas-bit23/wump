#!/usr/bin/env node
// Captures real desktop + mobile screenshots via Playwright Chromium against a running local server
// and asserts: 0 console errors, 0 page errors, 100% /api/img 200 image/*, 0 mobile horizontal overflow,
// and visible "Data by Coingecko API" attribution.
// Usage: node scripts/screenshots.mjs <kolMint> <gradMint>

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("/workspace/node_modules/playwright");

const BASE = process.env.WUMP_TEST_URL || "http://127.0.0.1:3099";
const MINT_1 = process.argv[2] || "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump";
const MINT_2 = process.argv[3] || "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const OUT_DIR = path.resolve(process.cwd(), "docs/screenshots");
fs.mkdirSync(OUT_DIR, { recursive: true });

async function checkPage(context, urlPath, outFile, opts = {}) {
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const imgStats = { total: 0, ok: 0, failed: [] };

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("response", (res) => {
    const u = res.url();
    if (u.includes("/api/img")) {
      imgStats.total++;
      const ct = res.headers()["content-type"] || "";
      if (res.status() === 200 && ct.startsWith("image/")) imgStats.ok++;
      else imgStats.failed.push(`${res.status()} ${ct} ${u}`);
    }
  });

  await page.goto(`${BASE}${urlPath}`, { waitUntil: "networkidle", timeout: 45_000 });
  if (opts.waitMs) await page.waitForTimeout(opts.waitMs);

  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    hasCgText: document.body.innerText.includes("Data by Coingecko API"),
    textLen: document.body.innerText.trim().length,
  }));

  await page.screenshot({ path: path.join(OUT_DIR, outFile), fullPage: opts.fullPage ?? true });
  await page.close();

  const overflow = metrics.scrollWidth > metrics.innerWidth + 1;
  console.log(
    `[SHOT] ${outFile} (${urlPath}) | text=${metrics.textLen} cg=${metrics.hasCgText} overflow=${overflow} (${metrics.scrollWidth}/${metrics.innerWidth}) imgs=${imgStats.ok}/${imgStats.total} consoleErr=${consoleErrors.length} pageErr=${pageErrors.length}`,
  );
  if (consoleErrors.length) console.error("  console errors:", consoleErrors);
  if (pageErrors.length) console.error("  page errors:", pageErrors);
  if (imgStats.failed.length) console.error("  failed imgs:", imgStats.failed);
  if (consoleErrors.length || pageErrors.length || imgStats.failed.length || !metrics.hasCgText || overflow) {
    throw new Error(`QA assertion failed on ${urlPath}`);
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

    await checkPage(desktop, "/", "home-desktop.png", { waitMs: 800 });
    await checkPage(mobile, "/", "home-mobile.png", { waitMs: 800 });

    await checkPage(desktop, `/t/${MINT_1}`, "token-desktop.png", { waitMs: 1800 });
    await checkPage(mobile, `/t/${MINT_1}`, "token-mobile.png", { waitMs: 1800 });

    await checkPage(desktop, `/t/${MINT_2}`, "token-grad-desktop.png", { waitMs: 1800 });
    await checkPage(mobile, `/t/${MINT_2}`, "token-grad-mobile.png", { waitMs: 1800 });

    await checkPage(desktop, "/accuracy", "accuracy-desktop.png", { waitMs: 800 });
    await checkPage(mobile, "/accuracy", "accuracy-mobile.png", { waitMs: 800 });

    await checkPage(desktop, "/track", "track-desktop.png", { waitMs: 600 });
    await checkPage(mobile, "/track", "track-mobile.png", { waitMs: 600 });

    await checkPage(desktop, "/docs", "docs-desktop.png", { waitMs: 600 });
    await checkPage(mobile, "/docs", "docs-mobile.png", { waitMs: 600 });

    // Save real OG share card PNG
    const ogRes = await fetch(`${BASE}/t/${MINT_1}/opengraph-image`);
    if (!ogRes.ok) throw new Error(`OG image returned ${ogRes.status}`);
    const ogBuf = Buffer.from(await ogRes.arrayBuffer());
    fs.writeFileSync(path.join(OUT_DIR, "share-card.png"), ogBuf);
    console.log(`[SHOT] share-card.png (/t/${MINT_1}/opengraph-image) | ${ogBuf.length} bytes, ${ogRes.headers.get("content-type")}`);

    await desktop.close();
    await mobile.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
