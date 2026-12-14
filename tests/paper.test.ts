import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pooledHistogram } from "../src/lib/kol-window.ts";
import { c2Score, fmtGapRange, fmtOffset, fmtPkt, gapCause, k3Score, parseGaps, type PaperSummaryRow } from "../src/lib/paper.ts";
import {
  buildK3Prediction,
  k3Before,
  k3Covered,
  resolveC2,
  resolveK3,
  sampleKeep,
  type K3Pred,
} from "../worker/paper/logic.ts";
import { computeOutcome, type Candle } from "../worker/paper/outcome-core.mjs";

const T = 1_765_000_800; // multiple of 900
/** 15-min candles from T-26h to T+30h, flat at 1 with a spike at `peakMin` after T. */
function candles15(peakMin: number, from = T - 26 * 3600, to = T + 30 * 3600): Candle[] {
  const out: Candle[] = [];
  for (let t = from; t < to; t += 900) {
    const spike = t === T + Math.floor((peakMin * 60) / 900) * 900;
    out.push([t, 1, spike ? 3 : 1.01, 0.99, 1, 100]);
  }
  return out.reverse(); // CoinGecko returns newest first
}

const pred = (over: Partial<K3Pred> = {}): K3Pred => ({
  id: 1,
  mint: "m",
  event_ts: new Date(T * 1000).toISOString(),
  win_start_min: 30,
  win_end_min: 180,
  base_start_min: 0,
  base_end_min: 20,
  ...over,
});

test("verbatim HitShit outcome-core copy is byte-identical to the source", () => {
  const src = "/workspace/hitshit/supabase/functions/_shared/outcome-core.mjs";
  const copy = readFileSync(new URL("../worker/paper/outcome-core.mjs", import.meta.url));
  const h = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  assert.equal(h(copy), "c4779a86685eebfb018bf5e16e91b561d7e67f8d8806902d2fd8a606c2888240");
  try {
    assert.equal(h(readFileSync(src)), h(copy));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; // source repo not on this machine
  }
});

test("K3 resolution: peak inside predicted window = correct; baseline scored on its own window", () => {
  const now = T + 40 * 3600;
  const r = resolveK3(pred(), candles15(60), now, {})!;
  assert.equal(r.status, "ok");
  assert.equal(r.ttp_min, 60);
  assert.equal(r.correct, true);
  assert.equal(r.label, true);
  assert.equal(r.baseline_correct, false);
  const r2 = resolveK3(pred(), candles15(600), now, {})!;
  assert.equal(r2.ttp_min, 600);
  assert.equal(r2.correct, false);
});

test("K3 resolution: window edges are inclusive (closed interval in log space)", () => {
  const now = T + 40 * 3600;
  assert.equal(resolveK3(pred({ win_start_min: 45, win_end_min: 90 }), candles15(45), now, {})!.correct, true);
  assert.equal(resolveK3(pred({ win_start_min: 15, win_end_min: 45 }), candles15(45), now, {})!.correct, true);
  assert.equal(resolveK3(pred({ win_start_min: 46, win_end_min: 90 }), candles15(45), now, {})!.correct, false);
});

test("K3 resolution: no candles -> no_data, data starting > 2h late -> late_data, before 24h -> null (pending)", () => {
  assert.equal(resolveK3(pred(), [], T + 40 * 3600, {})!.status, "no_data");
  const late = candles15(0, T + 3 * 3600, T + 30 * 3600);
  assert.equal(resolveK3(pred(), late, T + 40 * 3600, {})!.status, "late_data");
  assert.equal(resolveK3(pred(), candles15(60), T + 10 * 3600, {}), null);
});

test("K3 grouped OHLCV page gives the same time-to-peak as HitShit's per-call fetch", () => {
  const all = candles15(300, T - 40 * 3600, T + 60 * 3600).reverse(); // ascending
  const page = (before: number) => all.filter((c) => c[0] < before).slice(-200).reverse();
  const now = T + 60 * 3600;
  const calls = [T, T + 3600, T + 5 * 3600];
  const B = k3Before(calls[0], now);
  const p = page(B);
  const cov = k3Covered(calls, p, B);
  assert.deepEqual(cov, [true, true, true]);
  for (const t of calls) {
    const ref = computeOutcome(page(t + 86400 + 900), t, 900, now);
    assert.deepEqual(computeOutcome(p, t, 900, now), ref);
  }
  // a call too old for this page is reported as not covered
  assert.deepEqual(k3Covered([T - 30 * 3600], p, B), [false]);
});

test("C2 resolution follows POD: p0 = open of first candle >= graduation minute, held iff close at +1h > p0", () => {
  const g = T + 30; // graduation 30s into a minute
  const mk = (p1h: number): Candle[] => {
    const c: Candle[] = [];
    for (let t = T; t <= T + 3600; t += 60) c.push([t, t === T ? 2 : 2, 2.5, 1.5, t >= T + 3540 ? p1h : 2, 1]);
    return c.reverse();
  };
  const p = { id: 7, event_ts: new Date(g * 1000).toISOString(), prob: 0.6, base_rate: 0.27 };
  const up = resolveC2(p, mk(2.2), {})!;
  assert.equal(up.label, true);
  assert.equal(up.correct, true);
  assert.equal(up.baseline_correct, false);
  assert.ok(Math.abs((up.brier_model as number) - 0.16) < 1e-12);
  assert.ok(Math.abs((up.brier_base as number) - 0.73 ** 2) < 1e-12);
  const flat = resolveC2(p, mk(2), {})!; // ret_1h = 0 is NOT held
  assert.equal(flat.label, false);
  assert.equal(flat.correct, false);
  assert.equal(flat.baseline_correct, true);
  assert.equal(resolveC2(p, [], {}), null);
});

test("K3 prediction: window + same-width pooled baseline + raw features; pooled fallback below 10 calls", () => {
  const pooled = pooledHistogram(Array.from({ length: 500 }, (_, i) => (i * 37) % 1441));
  const meta = { modelVersion: "v", gitCommit: "g", defHash: "h" };
  const hist = Array.from({ length: 30 }, (_, i) => ({ tsSec: T - 10 * 86400 + i * 3600, ttp: 600 + (i % 5) }));
  const p = buildK3Prediction({ shillId: 5, channel: "c", mint: "m", symbol: null, callTsSec: T, seenAt: null, history: hist, pooled, pooledMeta: { nCalls: 500, asOf: null }, nowSec: T + 60 }, meta)!;
  assert.equal(p.event_id, "shill:5");
  assert.equal(p.k3_source, "kol");
  assert.equal(p.n_history, 30);
  const w = (p.win_end_min as number) - (p.win_start_min as number);
  const bw = Math.log1p(p.base_end_min as number) - Math.log1p(p.base_start_min as number);
  assert.ok(Math.abs(Math.log1p(p.win_end_min as number) - Math.log1p(p.win_start_min as number) - bw) < 1e-9 && w > 0);
  const f = p.features as Record<string, unknown>;
  assert.equal((f.hist_ttp as number[]).length, 30);
  assert.equal(f.lag_s, 60);
  const few = buildK3Prediction({ shillId: 6, channel: "c", mint: "m", symbol: null, callTsSec: T, seenAt: null, history: hist.slice(0, 9), pooled, pooledMeta: { nCalls: 500, asOf: null }, nowSec: T }, meta)!;
  assert.equal(few.k3_source, "pooled");
  assert.equal(few.win_start_min, few.base_start_min);
});

test("deterministic sampling: k=1 keeps everything; k>1 depends only on the mint", () => {
  const h = (s: string) => createHash("sha256").update(s).digest("hex");
  assert.equal(sampleKeep("abc", 1, h), true);
  assert.equal(sampleKeep("abc", 3, h), sampleKeep("abc", 3, h));
});

test("append-only DDL: triggers block UPDATE/DELETE/TRUNCATE on both tables; anon has no write grants", () => {
  const sql = readFileSync(new URL("../supabase/migrations/0003_paper_forward_test.sql", import.meta.url), "utf8");
  for (const t of ["wump_paper_predictions", "wump_paper_resolutions"]) {
    assert.match(sql, new RegExp(`before update or delete on public\\.${t}\\s+for each row execute function private\\.wump_paper_append_only`));
    assert.match(sql, new RegExp(`before truncate on public\\.${t}`));
  }
  assert.match(sql, /raise exception 'wump paper tables are append-only/);
  assert.match(sql, /revoke insert, update, delete, truncate on public\.%I from anon, authenticated/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)/i);
  assert.match(sql, /on conflict \(event_id\) do nothing/);
  assert.match(sql, /on conflict \(prediction_id\) do nothing/);
  assert.match(sql, /now\(\) < r\.event_ts \+ interval '1 hour'/);
});

test("scores: K3 hit/lift and C2 Brier skill vs base rate", () => {
  const row = (o: Partial<PaperSummaryRow>): PaperSummaryRow => ({
    kind: "k3", n_predictions: 0, n_pending: 0, n_resolved: 0, n_no_data: 0, n_scored: 0, n_correct: 0, n_baseline_correct: 0,
    brier_model_sum: null, brier_base_sum: null, n_label_true: 0, first_predicted_at: null, last_predicted_at: null,
    next_resolve_after: null, last_resolved_at: null, ...o,
  });
  assert.deepEqual(k3Score(row({})), { n: 0, hit: null, baseHit: null, lift: null });
  const k = k3Score(row({ n_scored: 100, n_correct: 55, n_baseline_correct: 44 }));
  assert.equal(k.hit, 0.55);
  assert.equal(k.lift, 1.25);
  const c = c2Score(row({ kind: "c2", n_scored: 10, n_correct: 8, n_baseline_correct: 7, brier_model_sum: 1.5, brier_base_sum: 2, n_label_true: 3 }));
  assert.ok(Math.abs((c.bss as number) - 0.25) < 1e-12);
  assert.equal(c.acc, 0.8);
  assert.equal(c.heldRate, 0.3);
  assert.equal(fmtOffset(163), "+2h43m");
  assert.equal(fmtOffset(5), "+5m");
});

test("K3 prediction stores exact selective-rule inputs; score = lambda*kolShare + (1-lambda)*pooledShare", async () => {
  const { k3HighConfidenceFromFeatures, k3HighConfidenceFromScore } = await import("../src/lib/selective.ts");
  const pooled = pooledHistogram(Array.from({ length: 800 }, (_, i) => (i * 13) % 1441));
  const meta = { modelVersion: "v", gitCommit: "g", defHash: "h" };
  for (const spread of [0, 3, 400]) {
    const hist = Array.from({ length: 40 }, (_, i) => ({ tsSec: T - 20 * 86400 + i * 3600, ttp: 30 + ((i * 7) % (spread + 1)) }));
    const p = buildK3Prediction({ shillId: 9, channel: "c", mint: "m", symbol: null, callTsSec: T, seenAt: null, history: hist, pooled, pooledMeta: { nCalls: 800, asOf: null }, nowSec: T }, meta)!;
    const f = p.features as Record<string, number | boolean>;
    const lam = p.lambda as number;
    assert.ok(Math.abs((f.k3_score as number) - (lam * (f.k3_kol_share as number) + (1 - lam) * (f.k3_pooled_share as number))) < 1e-12);
    assert.equal(f.k3_high_conf, k3HighConfidenceFromScore(f.k3_score as number, p.n_history as number));
    assert.equal(f.k3_high_conf, k3HighConfidenceFromFeatures({ nHistory: p.n_history as number, kolShare: f.k3_kol_share as number, pooledShare: f.k3_pooled_share as number }));
  }
});

test("high-confidence live score applies the frozen rules to stored features (K3 score >= 0.62 & n >= 10; C2 p >= 0.50, not the HIGH bucket)", async () => {
  const { hcScore } = await import("../src/lib/paper.ts");
  const k = (score: number | null, n: number, correct: boolean, base: boolean, src = "kol") =>
    ({ correct, baseline_correct: base, label: correct, p: { kind: "k3" as const, k3_source: src, n_history: n, prob: null, k3_score: score } });
  const c = (prob: number, held: boolean) =>
    ({ correct: null, baseline_correct: null, label: held, p: { kind: "c2" as const, k3_source: null, n_history: null, prob, k3_score: null } });
  const s = hcScore([
    k(0.7, 30, true, false), k(0.62, 30, true, true), k(0.61, 30, true, false), k(0.9, 9, true, false), k(0.9, 30, false, false, "pooled"),
    c(0.55, true), c(0.5, false), c(0.45, true), c(0.1, false),
  ]);
  assert.equal(s.k3.n, 2);
  assert.equal(s.k3.hit, 1);
  assert.equal(s.k3.baseHit, 0.5);
  assert.equal(s.k3.lift, 2);
  assert.equal(s.c2.n, 2);
  assert.equal(s.c2.precision, 0.5);
  assert.equal(s.c2.nAll, 4);
  assert.equal(s.c2.heldAll, 0.5);
});

test("parseGaps: validates, drops malformed entries, sorts oldest first", () => {
  assert.deepEqual(parseGaps(null), []);
  assert.deepEqual(parseGaps({}), []);
  const g = parseGaps([
    { from: "2026-12-20T00:00:00Z", to: null, reason: 7 },
    { from: "nope", to: "2026-12-14T04:12:44.077Z" },
    "x",
    { from: "2026-12-13T12:31:52Z", to: "2026-12-14T04:12:44.077Z", reason: "box replaced; worker down", skipped_shill_ids_after: 87802 },
  ]);
  assert.deepEqual(g, [
    { from: "2026-12-13T12:31:52Z", to: "2026-12-14T04:12:44.077Z", reason: "box replaced; worker down" },
    { from: "2026-12-20T00:00:00Z", to: null, reason: null },
  ]);
});

test("fmtGapRange: PKT (UTC+5), 24h clock, open gaps", () => {
  assert.equal(fmtGapRange({ from: "2026-12-13T12:31:52Z", to: "2026-12-14T04:12:44.077Z", reason: null }), "Dec 13, 17:31 – Dec 14, 09:12 PKT");
  assert.equal(fmtGapRange({ from: "2026-12-13T19:05:00Z", to: null, reason: null }), "since Dec 14, 00:05 PKT");
  assert.equal(fmtPkt("2026-12-13T19:05:00Z"), "Dec 14, 00:05 PKT");
});

test("gapCause: short public label only for restarts", () => {
  assert.equal(gapCause("box replaced; worker down; K3 shills ... skipped"), "server restart");
  assert.equal(gapCause("CoinGecko outage"), null);
  assert.equal(gapCause(null), null);
});
