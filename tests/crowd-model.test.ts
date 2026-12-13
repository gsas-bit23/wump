import test from "node:test";
import assert from "node:assert/strict";
import { crowdFeatures, crowdHeldProbability, CROWD_BASE_RATE } from "../src/lib/crowd-model.ts";

const base = { ttgS: 600, p0Usd: 0.00007, mayhem: false, graduatedAtSec: 1797000000, creator: "DEV", createSlot: 100 };

test("features: bundle/sniper/creator shares and large-buyer counts", () => {
  const f = crowdFeatures({
    ...base,
    curveTransfers: [
      { sig: "a", slot: 100, owner: "DEV", deltaUi: 20e6 },
      { sig: "b", slot: 100, owner: "B1", deltaUi: 30e6 },
      { sig: "c", slot: 102, owner: "S1", deltaUi: 10e6 },
      { sig: "d", slot: 500, owner: "S1", deltaUi: -10e6 },
      { sig: "e", slot: 900, owner: "W", deltaUi: 5e6 },
    ],
  });
  assert.equal(f.creatorShare, 2);
  assert.equal(f.bundleShare, 3);
  assert.equal(f.sniperShare, 1);
  assert.equal(f.nLargeBuyers, 3); // DEV, B1, W (S1 nets to 0)
  assert.ok(Math.abs((f.top10Share as number) - 5.5) < 1e-9);
  assert.ok(Math.abs((f.logLargeTx as number) - Math.log1p(5)) < 1e-12);
});

test("probability is a valid probability; heavy large-transfer activity lowers it", () => {
  const quiet = crowdHeldProbability(crowdFeatures({ ...base, curveTransfers: [{ sig: "x", slot: 300, owner: "A", deltaUi: 2e6 }] }));
  const busy = crowdHeldProbability(crowdFeatures({ ...base, curveTransfers: Array.from({ length: 400 }, (_, i) => ({ sig: "s" + i, slot: 300 + i, owner: "A" + (i % 50), deltaUi: i % 2 ? 2e6 : -1.5e6 })) }));
  assert.ok(quiet > 0 && quiet < 1 && busy > 0 && busy < 1);
  assert.ok(busy < quiet);
  assert.ok(CROWD_BASE_RATE > 0.2 && CROWD_BASE_RATE < 0.35);
});
