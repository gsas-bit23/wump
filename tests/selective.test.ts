import test from "node:test";
import assert from "node:assert/strict";
import { pooledHistogram, kolPeakWindow } from "../src/lib/kol-window.ts";
import { k3Confidence, k3HighConfidenceFromFeatures, k3HighConfidenceFromScore, c2HighConfidence, K3_HC_THRESHOLD, C2_HC_THRESHOLD } from "../src/lib/selective.ts";

test("frozen thresholds", () => {
  assert.equal(K3_HC_THRESHOLD, 0.62);
  assert.equal(C2_HC_THRESHOLD, 0.5);
});

test("K3: < 10 resolved calls is never high confidence", () => {
  const pooled = pooledHistogram(Array.from({ length: 300 }, (_, i) => (i * 7) % 300));
  const c = k3Confidence([600, 700, 800], pooled)!;
  assert.equal(c.score, null);
  assert.equal(c.highConfidence, false);
  assert.equal(k3HighConfidenceFromFeatures({ nHistory: 9, kolShare: 1, pooledShare: 1 }), false);
  assert.equal(k3HighConfidenceFromScore(0.99, 9), false);
});

test("K3: concentrated KOL history -> high confidence; dispersed -> not", () => {
  const pooled = pooledHistogram([...Array(400).fill(5), ...Array(300).fill(60), ...Array(300).fill(900)]);
  const tight = k3Confidence(Array(40).fill(900), pooled)!;
  assert.ok(tight.score! >= 0.62 && tight.highConfidence);
  const spread = k3Confidence([0, 0, 1, 1440, 1440, 1440, 2, 1300, 3, 1200, 4, 1100], pooled)!;
  assert.ok(spread.score! < 0.62 && !spread.highConfidence, String(spread.score));
});

test("K3: score equals lambda*kolShare + (1-lambda)*pooledShare and matches the feature-level rule", () => {
  const pooled = pooledHistogram(Array.from({ length: 1000 }, (_, i) => Math.round(Math.expm1((i / 1000) * Math.log1p(1440)))));
  for (const hist of [Array(25).fill(30), Array.from({ length: 30 }, (_, i) => i * 40), Array.from({ length: 12 }, (_, i) => 2 ** i)]) {
    const c = k3Confidence(hist, pooled)!;
    assert.ok(Math.abs(c.score! - (c.lambda * c.kolShare! + (1 - c.lambda) * c.pooledShare)) < 1e-12);
    assert.equal(k3HighConfidenceFromFeatures({ nHistory: c.nHistory, kolShare: c.kolShare!, pooledShare: c.pooledShare }), c.highConfidence);
    assert.equal(k3HighConfidenceFromScore(c.score, c.nHistory), c.highConfidence);
    const w = kolPeakWindow(hist, pooled)!;
    assert.equal(c.lambda, w.lambda);
  }
});

test("C2: p >= 0.50 is a confident 'will hold' call", () => {
  assert.equal(c2HighConfidence(0.5), true);
  assert.equal(c2HighConfidence(0.73), true);
  assert.equal(c2HighConfidence(0.4999), false);
  assert.equal(c2HighConfidence(0.45), false); // the app's display bucket "high" starts at 0.40; HC needs 0.50
  assert.equal(c2HighConfidence(null), false);
  assert.equal(c2HighConfidence(Number.NaN), false);
});
