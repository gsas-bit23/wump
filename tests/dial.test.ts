import { test } from "node:test";
import assert from "node:assert/strict";
import { DIAL_MAX_MIN, dotsFromBins, fmtDialTime, fracToMin, fracToRad, logBinCounts, minToFrac } from "../src/lib/dial.ts";

test("log-time dial maps 0 → 0 and 24 h → 1, monotonic, invertible", () => {
  assert.equal(minToFrac(0), 0);
  assert.equal(minToFrac(DIAL_MAX_MIN), 1);
  assert.equal(minToFrac(-5), 0);
  assert.equal(minToFrac(99999), 1);
  let prev = -1;
  for (const m of [0, 1, 5, 30, 120, 480, 1440]) {
    const f = minToFrac(m);
    assert.ok(f > prev);
    prev = f;
    assert.ok(Math.abs(fracToMin(f) - m) < 1e-9);
  }
});

test("dial angles span 135° → 405° (270° sweep, open at the bottom)", () => {
  assert.ok(Math.abs(fracToRad(0) - (135 * Math.PI) / 180) < 1e-12);
  assert.ok(Math.abs(fracToRad(1) - (405 * Math.PI) / 180) < 1e-12);
});

test("fmtDialTime", () => {
  assert.equal(fmtDialTime(0), "+0m");
  assert.equal(fmtDialTime(5), "+5m");
  assert.equal(fmtDialTime(166), "+2h46m");
  assert.equal(fmtDialTime(120), "+2h");
  assert.equal(fmtDialTime(3000), "+24h");
});

test("logBinCounts conserves the total and puts minute 0 in bin 0", () => {
  const counts = new Array(1441).fill(0).map((_, i) => (i % 7) + (i === 0 ? 100 : 0));
  const bins = logBinCounts(counts, 72);
  assert.equal(bins.length, 72);
  assert.equal(bins.reduce((a, b) => a + b, 0), counts.reduce((a, b) => a + b, 0));
  assert.ok(bins[0] >= 100);
  assert.equal(bins[71] > 0, true);
});

test("dotsFromBins is deterministic, one dot per perDot calls, ordered by time", () => {
  const bins = [10, 0, 25, 5];
  const a = dotsFromBins(bins, 5, 3);
  const b = dotsFromBins(bins, 5, 3);
  assert.deepEqual(a, b);
  assert.equal(a.length, 2 + 0 + 5 + 1);
  for (let i = 1; i < a.length; i++) assert.ok(a[i].f >= a[i - 1].f);
  for (const d of a) assert.ok(d.f >= 0 && d.f < 1 && d.r >= 0 && d.r < 1);
  assert.equal(a[0].o, 0);
});
