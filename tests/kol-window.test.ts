import test from "node:test";
import assert from "node:assert/strict";
import { pooledHistogram, pooledHdrWidth, kolPeakWindow, windowHit, KOL_MIN_HISTORY } from "../src/lib/kol-window.ts";

test("pooled HDR50 width covers half of the pooled calls", () => {
  const pooled = pooledHistogram([0, 0, 0, 5, 10, 20, 60, 120, 600, 1440]);
  const w = pooledHdrWidth(pooled);
  assert.ok(w > 0 && w < Math.log1p(1440));
});

test("KOL with < 10 resolved calls falls back to the pooled window", () => {
  const pooled = pooledHistogram(Array.from({ length: 200 }, (_, i) => (i * 7) % 300));
  const w = kolPeakWindow([600, 700, 800], pooled)!;
  assert.equal(w.source, "pooled");
  assert.equal(w.lambda, 0);
});

test("KOL window shifts toward the KOL's own late peaks", () => {
  const pooled = pooledHistogram([...Array(500).fill(5), ...Array(100).fill(600)]);
  const early = kolPeakWindow(Array(30).fill(5), pooled)!;
  const late = kolPeakWindow(Array(30).fill(900), pooled)!;
  assert.equal(late.source, "kol");
  assert.ok(late.startMin > early.startMin, `${late.startMin} > ${early.startMin}`);
  assert.ok(windowHit(late, 900));
  assert.ok(Array(KOL_MIN_HISTORY).length === 10);
});
