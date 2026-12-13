// Wump live paper-trading forward test worker (pm2 "wump-paper").
// - Predicts K3 (KOL peak window) for every NEW KOL call and C2 (1h hold odds) for every NEW pump.fun graduation,
//   immediately, into the append-only table wump_paper_predictions (forward only: events after the test start).
// - Resolves them later from CoinGecko onchain OHLCV with the exact HitShit / POD label code into
//   wump_paper_resolutions (append-only).
// Run: node worker/paper/main.ts   (env from /workspace/wump-secrets/env via the launcher; secrets never logged)
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { refreshKolTtp, supaRpc, supaSelect, wumpIngest, wumpUsageAdd } from "../../src/lib/db.ts";
import { computeC2Features } from "../../src/lib/crowd-live.ts";
import { c2Eligibility, CROWD_MODEL_VERSION, type PodGradRow } from "../../src/lib/crowd.ts";
import { toPooledCounts } from "../../src/lib/kol-timing.ts";
import type { Candle, PoolRef } from "./outcome-core.mjs";
import {
  buildC2Prediction,
  buildK3Prediction,
  k3Before,
  k3Covered,
  K3_VERSION,
  pickK3Pool,
  resolveC2,
  resolveK3,
  sampleKeep,
  type C2Pred,
  type K3Pred,
  type KolHistoryRow,
  type Meta,
} from "./logic.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROGRESS = process.env.PAPER_PROGRESS_FILE ?? "/workspace/wump-notes/PROGRESS.md";
const CG_BASE = "https://pro-api.coingecko.com/api/v3";
const WUMP_KEY_START = 32_760; // GET /key current_total_monthly_calls at Wump project start
const ACCOUNT_KEY_STOP = Number(process.env.PAPER_ACCOUNT_KEY_STOP ?? 400_000); // account-wide backstop: GET /key current_total_monthly_calls (plan 500k/month)
const PAPER_CG_CAP = Number(process.env.PAPER_CG_CAP ?? 25_000); // forward-test CoinGecko budget
const SAMPLE_MOD = Number(process.env.PAPER_SAMPLE_MOD ?? 1); // 1 = no sampling (pre-declared; see worker/paper/README.md)
const STATE_KEY = "paper_state";

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const nowSec = () => Math.floor(Date.now() / 1000);

// ------------------------------------------------------------------------------------------------ provenance
const DEF_FILES = [
  "src/lib/kol-window.ts",
  "src/lib/crowd-model.ts",
  "src/lib/crowd-model.json",
  "src/lib/crowd.ts",
  "src/lib/crowd-live.ts",
  "src/lib/selective.ts",
  "worker/paper/outcome-core.mjs",
  "worker/paper/pod-label.ts",
  "worker/paper/logic.ts",
];
const defHashes: Record<string, string> = Object.fromEntries(DEF_FILES.map((f) => [f, sha(readFileSync(join(ROOT, f)))]));
const DEF_HASH = sha(JSON.stringify(defHashes));
let GIT = "unknown";
try {
  GIT = execSync("git rev-parse --short=12 HEAD", { cwd: ROOT }).toString().trim();
  const dirty = execSync(`git status --porcelain -- ${DEF_FILES.join(" ")} worker/paper/main.ts`, { cwd: ROOT }).toString().trim();
  if (dirty) GIT += "-dirty";
} catch { /* keep unknown */ }
const metaK3: Meta = { modelVersion: K3_VERSION, gitCommit: GIT, defHash: DEF_HASH };
const metaC2: Meta = { modelVersion: CROWD_MODEL_VERSION, gitCommit: GIT, defHash: DEF_HASH };

// ------------------------------------------------------------------------------------------------ state
interface State {
  started_at: string;
  shill_wm: number;
  git_commit: string;
  def_hash: string;
  defs: Record<string, string>;
  sample_mod: number;
}
let state: State;

async function loadState(): Promise<State> {
  const rows = await supaSelect<{ v: State }>(`wump_kv?k=eq.${STATE_KEY}&select=v`);
  if (rows[0]?.v?.started_at) return rows[0].v;
  const top = await supaSelect<{ id: number }>("shills?select=id&order=id.desc&limit=1");
  const s: State = {
    started_at: new Date().toISOString(),
    shill_wm: top[0]?.id ?? 0,
    git_commit: GIT,
    def_hash: DEF_HASH,
    defs: defHashes,
    sample_mod: SAMPLE_MOD,
  };
  await saveState(s);
  log("paper: forward test START", s.started_at, "shill watermark", s.shill_wm);
  return s;
}
async function saveState(s: State) {
  await wumpIngest("wump_kv", [{ k: STATE_KEY, v: s, updated_at: new Date().toISOString() }], "k");
}

// ------------------------------------------------------------------------------------------------ CoinGecko
const cg = { credits: 0, byKey: {} as Record<string, number>, unflushed: 0, unflushedBy: {} as Record<string, number>, wumpTotal: 0, accountCalls: 0, keyAt: 0, stopped: "" };
class BudgetStop extends Error {}

async function refreshKey() {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) return;
  const r = await fetch(`${CG_BASE}/key`, { headers: { "x-cg-pro-api-key": key }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (r?.ok) {
    const j = (await r.json()) as { current_total_monthly_calls?: number };
    if (typeof j.current_total_monthly_calls === "number") {
      cg.wumpTotal = j.current_total_monthly_calls - WUMP_KEY_START;
      cg.accountCalls = j.current_total_monthly_calls;
      cg.keyAt = Date.now();
    }
  }
}

function budgetCheck() {
  if (cg.accountCalls >= ACCOUNT_KEY_STOP) cg.stopped = `account total ${cg.accountCalls} >= ${ACCOUNT_KEY_STOP}`;
  // forward-test cap counts ONLY this worker's own credits (persisted in wump_usage src=paper)
  else if (cg.credits >= PAPER_CG_CAP) cg.stopped = `paper credits ${cg.credits} >= ${PAPER_CG_CAP}`;
  else cg.stopped = "";
  if (cg.stopped) throw new BudgetStop(cg.stopped);
}

let cgInflight = 0;
/** GET onchain path. Returns parsed JSON, or null for 404. Throws on other failures (caller retries later). */
async function cgGet<T>(path: string, key: string): Promise<T | null> {
  budgetCheck();
  while (cgInflight >= 4) await sleep(50);
  cgInflight++;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      cg.credits++;
      cg.wumpTotal++;
      cg.accountCalls++;
      cg.unflushed++;
      cg.byKey[key] = (cg.byKey[key] ?? 0) + 1;
      cg.unflushedBy[key] = (cg.unflushedBy[key] ?? 0) + 1;
      const r = await fetch(`${CG_BASE}${path}`, {
        headers: { "x-cg-pro-api-key": process.env.COINGECKO_API_KEY ?? "", accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      }).catch(() => null);
      if (r?.ok) return (await r.json()) as T;
      if (r?.status === 404) return null;
      if (r && r.status !== 429 && r.status < 500) throw new Error(`cg ${r.status}`);
      await sleep(1500 * (attempt + 1));
    }
    throw new Error("cg failed after retries");
  } finally {
    cgInflight--;
  }
}

const heliusCounts: Record<string, number> = {};
async function flushUsage() {
  const h = { ...heliusCounts };
  for (const k of Object.keys(heliusCounts)) delete heliusCounts[k];
  const n = cg.unflushed, by = cg.unflushedBy;
  cg.unflushed = 0;
  cg.unflushedBy = {};
  if (n || Object.keys(h).length) await wumpUsageAdd("paper", n, by, h, n);
}

// ------------------------------------------------------------------------------------------------ K3 predictions
let pooled: Float64Array | null = null;
let pooledMeta: { nCalls: number | null; asOf: string | null } = { nCalls: null, asOf: null };
let pooledAt = 0;

async function refreshPooled(force = false) {
  if (!force && Date.now() - pooledAt < 30 * 60_000 && pooled) return;
  try {
    const r = await refreshKolTtp(3300);
    if (r?.refreshed) log("pooled K3 histogram refreshed", JSON.stringify(r));
  } catch (e) {
    log("refreshKolTtp failed", (e as Error).message);
  }
  const rows = await supaSelect<{ v: { counts: number[]; nCalls: number; asOf: string } }>("wump_kv?k=eq.kol_pooled_ttp_hist&select=v");
  const c = toPooledCounts(rows[0]?.v?.counts);
  if (c) {
    pooled = c;
    pooledMeta = { nCalls: rows[0].v.nCalls ?? null, asOf: rows[0].v.asOf ?? null };
    pooledAt = Date.now();
  }
}

const histCache = new Map<string, { at: number; rows: KolHistoryRow[] }>();
async function kolHistory(channel: string): Promise<KolHistoryRow[]> {
  const c = histCache.get(channel);
  if (c && Date.now() - c.at < 10 * 60_000) return c.rows;
  const rows = await supaRpc<{ ts: string; ttp: number }[]>("wump_paper_kol_history", { p_channel: channel });
  const out = (rows ?? []).map((r) => ({ tsSec: Math.floor(Date.parse(r.ts) / 1000), ttp: Number(r.ttp) }));
  histCache.set(channel, { at: Date.now(), rows: out });
  return out;
}

const stats = { k3Pred: 0, k3Skip: 0, c2Pred: 0, c2Skip: 0, c2Late: 0, k3Res: 0, c2Res: 0, errors: 0 };

async function insertPredictions(rows: Record<string, unknown>[]): Promise<number> {
  if (!rows.length) return 0;
  const secret = process.env.WUMP_INGEST_SECRET;
  return (await supaRpc<number>("wump_paper_insert", { secret, rows })) ?? 0;
}

async function pollShills() {
  if (!pooled) await refreshPooled(true);
  if (!pooled) return log("no pooled histogram yet");
  const rows = await supaSelect<{ id: number; channel: string; ca: string; ts: string; created_at: string | null }>(
    `shills?id=gt.${state.shill_wm}&select=id,channel,ca,ts,created_at&order=id.asc&limit=500`,
  );
  if (!rows.length) return;
  const start = Date.parse(state.started_at);
  const fresh = rows.filter((r) => Date.parse(r.ts) >= start && Date.parse(r.ts) > Date.now() - 23.5 * 3600e3 && sampleKeep(r.ca, state.sample_mod, sha));
  stats.k3Skip += rows.length - fresh.length;
  const syms = new Map<string, string | null>();
  const cas = [...new Set(fresh.map((r) => r.ca))];
  for (let i = 0; i < cas.length; i += 80) {
    const t = await supaSelect<{ ca: string; symbol: string | null }>(`tokens?ca=in.(${cas.slice(i, i + 80).join(",")})&select=ca,symbol`).catch(() => []);
    for (const x of t) syms.set(x.ca, x.symbol);
  }
  const preds: Record<string, unknown>[] = [];
  for (const r of fresh) {
    const history = await kolHistory(r.channel);
    const p = buildK3Prediction(
      {
        shillId: r.id, channel: r.channel, mint: r.ca, symbol: syms.get(r.ca) ?? null,
        callTsSec: Math.floor(Date.parse(r.ts) / 1000), seenAt: r.created_at, history, pooled, pooledMeta, nowSec: nowSec(),
      },
      metaK3,
    );
    if (p) preds.push(p);
  }
  let n = 0;
  for (let i = 0; i < preds.length; i += 100) n += await insertPredictions(preds.slice(i, i + 100));
  stats.k3Pred += n;
  state.shill_wm = rows[rows.length - 1].id;
  await saveState(state);
  if (rows.length) log(`k3: ${rows.length} new shills, ${fresh.length} forward, inserted ${n} (wm ${state.shill_wm})`);
}

// ------------------------------------------------------------------------------------------------ C2 predictions
const c2Done = new Set<string>();
const c2Fail = new Map<string, number>();

async function pollGrads() {
  const since = new Date(Math.max(Date.parse(state.started_at), Date.now() - 55 * 60_000)).toISOString();
  const rows = await supaSelect<PodGradRow & { symbol: string | null; cg_at: string | null; helius_at: string | null }>(
    `pod_graduations?launchpad=eq.pumpfun&graduated_at=gte.${since}&p0=gt.0&curve=not.is.null` +
      `&select=mint,launchpad,graduated_at,ttg_s,p0,mayhem,curve,pool,symbol,cg_at,helius_at&order=graduated_at.asc&limit=200`,
  );
  const todo = rows.filter((r) => !c2Done.has(r.mint) && sampleKeep(r.mint, state.sample_mod, sha));
  let i = 0;
  const work = async () => {
    while (i < todo.length) {
      const r = todo[i++];
      if (!c2Eligibility(r).ok) { c2Done.add(r.mint); stats.c2Skip++; continue; }
      const g = Date.parse(r.graduated_at as string) / 1000;
      if (nowSec() > g + 3300) { c2Done.add(r.mint); stats.c2Late++; continue; } // too close to the 1h horizon
      try {
        const inp = await computeC2Features(r.mint, r, heliusCounts);
        if (!inp) throw new Error("helius no data");
        const seen = [r.helius_at, r.cg_at].filter(Boolean).sort()[0] ?? null;
        const p = buildC2Prediction(
          {
            mint: r.mint, symbol: r.symbol, graduatedAt: new Date(g * 1000).toISOString(), seenAt: seen, features: inp.features,
            inputs: { ttg_s: r.ttg_s, p0: Number(r.p0), mayhem: r.mayhem, creator: inp.creator, create_slot: inp.createSlot, n_curve_txs: inp.nCurveTxs, curve: r.curve },
            nowSec: nowSec(),
          },
          metaC2,
        );
        const n = await insertPredictions([p]);
        stats.c2Pred += n;
        c2Done.add(r.mint);
        log(`c2: ${r.symbol ?? r.mint.slice(0, 6)} p=${(p.prob as number).toFixed(3)} ${p.bucket} inserted=${n} lag=${Math.round(nowSec() - g)}s`);
      } catch (e) {
        const f = (c2Fail.get(r.mint) ?? 0) + 1;
        c2Fail.set(r.mint, f);
        if (f >= 5) { c2Done.add(r.mint); stats.c2Skip++; }
        log(`c2 feature fail ${r.mint} (${f}):`, (e as Error).message);
      }
    }
  };
  await Promise.all([work(), work(), work()]);
}

// ------------------------------------------------------------------------------------------------ resolution
const resolved = new Set<number>();
const tries = new Map<number, { n: number; next: number }>();
const poolCache = new Map<string, { pools: PoolRef[]; src: string }>();

async function insertResolutions(rows: Record<string, unknown>[]) {
  if (!rows.length) return 0;
  const n = (await supaRpc<number>("wump_paper_resolve", { secret: process.env.WUMP_INGEST_SECRET, rows })) ?? 0;
  for (const r of rows) resolved.add(r.prediction_id as number);
  return n;
}

async function loadResolved() {
  for (let off = 0; ; off += 1000) {
    const rows = await supaSelect<{ prediction_id: number }>(`wump_paper_resolutions?select=prediction_id&order=prediction_id.asc&offset=${off}&limit=1000`);
    for (const r of rows) resolved.add(r.prediction_id);
    if (rows.length < 1000) break;
  }
  for (let off = 0; ; off += 1000) {
    const rows = await supaSelect<{ mint: string }>(`wump_paper_predictions?kind=eq.c2&select=mint&order=id.asc&offset=${off}&limit=1000`);
    for (const r of rows) c2Done.add(r.mint);
    if (rows.length < 1000) break;
  }
}

async function duePredictions<T>(kind: "k3" | "c2", cols: string): Promise<T[]> {
  const out: (T & { id: number })[] = [];
  const now = new Date().toISOString();
  for (let off = 0; ; off += 1000) {
    const rows = await supaSelect<T & { id: number }>(
      `wump_paper_predictions?kind=eq.${kind}&resolve_after=lte.${now}&select=id,${cols}&order=id.asc&offset=${off}&limit=1000`,
    );
    out.push(...rows.filter((r) => !resolved.has(r.id) && (tries.get(r.id)?.next ?? 0) <= Date.now()));
    if (rows.length < 1000) break;
  }
  return out;
}

function bumpTry(id: number, max: number, waitMin: number): boolean {
  const t = tries.get(id) ?? { n: 0, next: 0 };
  t.n++;
  t.next = Date.now() + waitMin * 60_000;
  tries.set(id, t);
  return t.n >= max;
}

async function poolsForK3(ca: string): Promise<{ pools: PoolRef[]; src: string }> {
  const c = poolCache.get(ca);
  if (c) return c;
  // HitShit's own rule: reuse the tokens row (pools saved at first scoring), else fetch /tokens/{ca}/pools page 1.
  const [tok] = await supaSelect<{ extra: { pools?: PoolRef[] } | null }>(`tokens?ca=eq.${ca}&select=extra`);
  let res: { pools: PoolRef[]; src: string };
  if (tok) res = { pools: tok.extra?.pools ?? [], src: "hitshit_tokens" };
  else {
    const d = await cgGet<{ data?: { attributes: { address: string; reserve_in_usd?: string; pool_created_at?: string } }[] }>(
      `/onchain/networks/solana/tokens/${ca}/pools?page=1`, "token_pools:paper_k3");
    const pools = (d?.data ?? []).slice(0, 8).map((p) => ({
      address: p.attributes.address, reserve: Number(p.attributes.reserve_in_usd || 0), created: p.attributes.pool_created_at ?? null,
    }));
    res = { pools, src: "cg_token_pools" };
  }
  poolCache.set(ca, res);
  return res;
}

async function resolveK3Due() {
  const due = await duePredictions<K3Pred>("k3", "mint,event_ts,win_start_min,win_end_min,base_start_min,base_end_min");
  if (!due.length) return;
  const byMint = new Map<string, K3Pred[]>();
  for (const p of due) byMint.set(p.mint, [...(byMint.get(p.mint) ?? []), p]);
  const out: Record<string, unknown>[] = [];
  for (const [ca, preds] of byMint) {
    try {
      const { pools, src: poolSrc } = await poolsForK3(ca);
      if (!pools.length) {
        for (const p of preds) out.push({ prediction_id: p.id, status: "no_pool", source: { pools_src: poolSrc } });
        continue;
      }
      const byPool = new Map<string, K3Pred[]>();
      for (const p of preds) {
        const pool = pickK3Pool(pools, Math.floor(Date.parse(p.event_ts) / 1000)) as string;
        byPool.set(pool, [...(byPool.get(pool) ?? []), p]);
      }
      for (const [pool, ps] of byPool) {
        let rest = [...ps].sort((a, b) => Date.parse(a.event_ts) - Date.parse(b.event_ts));
        for (let fetches = 0; rest.length && fetches < 4; fetches++) {
          const t0 = Math.floor(Date.parse(rest[0].event_ts) / 1000);
          const now = nowSec();
          let before = k3Before(t0, now);
          let d = await cgGet<{ data?: { attributes?: { ohlcv_list?: Candle[] } } }>(
            `/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=15&limit=200&currency=usd&token=${ca}&before_timestamp=${before}`, "ohlcv:paper_k3");
          let list = d?.data?.attributes?.ohlcv_list ?? [];
          let cov = k3Covered(rest.map((p) => Math.floor(Date.parse(p.event_ts) / 1000)), list, before);
          if (!cov[0]) {
            // exact HitShit fetch for the earliest call
            before = Math.min(t0 + 86400 + 900, now);
            d = await cgGet<{ data?: { attributes?: { ohlcv_list?: Candle[] } } }>(`/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=15&limit=200&currency=usd&token=${ca}&before_timestamp=${before}`, "ohlcv:paper_k3");
            list = d?.data?.attributes?.ohlcv_list ?? [];
            cov = rest.map((_, i) => i === 0);
          }
          const keep: K3Pred[] = [];
          rest.forEach((p, i) => {
            if (!cov[i]) return keep.push(p);
            const r = resolveK3(p, list, nowSec(), { pool, pools_src: poolSrc, tf: "minute", aggregate: 15, limit: 200, before, n_candles: list.length, def: "hitshit outcome-core@658a2de computeOutcome(c,t,900)" });
            if (r) out.push(r);
          });
          rest = keep;
        }
      }
    } catch (e) {
      if (e instanceof BudgetStop) { log("k3 resolve stopped:", e.message); break; }
      stats.errors++;
      for (const p of preds) if (bumpTry(p.id, 6, 10)) out.push({ prediction_id: p.id, status: "no_data", source: { reason: "fetch_failed", error: (e as Error).message.slice(0, 80) } });
      log("k3 resolve error", ca, (e as Error).message);
    }
    if (out.length >= 100) { const b = out.splice(0); stats.k3Res += await insertResolutions(b); }
  }
  stats.k3Res += await insertResolutions(out);
}

async function findPodPool(mint: string): Promise<string | null> {
  // POD study.ts findPool (verbatim logic): first PumpSwap pool of the token
  const r = await cgGet<{ data?: { attributes: { address: string }; relationships?: { dex?: { data?: { id?: string } } } }[] }>(
    `/onchain/networks/solana/tokens/${mint}/pools?page=1`, "token_pools:paper_c2");
  const pick = (r?.data ?? []).find((p) => /pump/i.test(p.relationships?.dex?.data?.id ?? "") && !/pump-fun|pumpfun$/i.test(p.relationships?.dex?.data?.id ?? "")) ?? null;
  return pick?.attributes?.address ?? null;
}

async function resolveC2Due() {
  const due = await duePredictions<C2Pred & { mint: string }>("c2", "mint,event_ts,prob,base_rate");
  if (!due.length) return;
  const mints = due.map((d) => d.mint);
  const pod = new Map<string, { pool: string | null; p0: number | null; ret_1h: number | null }>();
  for (let i = 0; i < mints.length; i += 80) {
    const rows = await supaSelect<{ mint: string; pool: string | null; p0: number | null; ret_1h: number | null }>(
      `pod_graduations?mint=in.(${mints.slice(i, i + 80).join(",")})&select=mint,pool,p0,ret_1h`);
    for (const r of rows) pod.set(r.mint, r);
  }
  const out: Record<string, unknown>[] = [];
  for (const p of due) {
    try {
      const pr = pod.get(p.mint);
      let pool = pr?.pool ?? null;
      let poolSrc = "pod";
      if (!pool) { pool = await findPodPool(p.mint); poolSrc = "cg_token_pools"; }
      if (!pool) {
        if (bumpTry(p.id, 4, 15)) out.push({ prediction_id: p.id, status: "no_pool", source: { reason: "no post-graduation pool on CoinGecko" } });
        continue;
      }
      const g = Math.floor(Date.parse(p.event_ts) / 1000);
      const d = await cgGet<{ data?: { attributes?: { ohlcv_list?: Candle[] } } }>(
        `/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=1&before_timestamp=${g + 3660}&limit=80&currency=usd&token=base`, "ohlcv:paper_c2");
      const list = d?.data?.attributes?.ohlcv_list ?? [];
      const src = { pool, pool_src: poolSrc, tf: "minute", aggregate: 1, limit: 80, before: g + 3660, n_candles: list.length, pod_p0: pr?.p0 ?? null, pod_ret_1h: pr?.ret_1h ?? null, def: "POD study.ts@1e33e41 entryPrice/priceAt, held = ret_1h > 0" };
      const r = resolveC2(p, list, src);
      if (r) out.push(r);
      else if (bumpTry(p.id, 4, 10)) out.push({ prediction_id: p.id, status: "no_data", source: { ...src, reason: "no CoinGecko candles for p0 / +1h" } });
    } catch (e) {
      if (e instanceof BudgetStop) { log("c2 resolve stopped:", e.message); break; }
      stats.errors++;
      if (bumpTry(p.id, 6, 10)) out.push({ prediction_id: p.id, status: "no_data", source: { reason: "fetch_failed" } });
      log("c2 resolve error", p.mint, (e as Error).message);
    }
  }
  stats.c2Res += await insertResolutions(out);
}

// ------------------------------------------------------------------------------------------------ health
async function summaryLine(): Promise<string> {
  const rows = await supaSelect<Record<string, number | string | null>>("wump_paper_summary?select=*").catch(() => []);
  const parts = rows.map((r) => `${r.kind}: pred=${r.n_predictions} pending=${r.n_pending} resolved=${r.n_resolved} nodata=${r.n_no_data} scored=${r.n_scored}`);
  return `${parts.join(" | ") || "no predictions yet"} | cg paper=${cg.credits} wumpTotal=${cg.wumpTotal} acct=${cg.accountCalls}${cg.stopped ? " STOPPED(" + cg.stopped + ")" : ""}`;
}

let lastHealth = 0;
async function health() {
  const line = await summaryLine();
  log("health", line, JSON.stringify(stats));
  if (Date.now() - lastHealth > 3 * 3600e3) {
    lastHealth = Date.now();
    try { appendFileSync(PROGRESS, `- ${new Date().toISOString().slice(0, 16)}Z paper: HEALTH ${line}\n`); } catch { /* ignore */ }
  }
}

// ------------------------------------------------------------------------------------------------ main
function loop(name: string, everyMs: number, fn: () => Promise<void>) {
  const run = async () => {
    try { await fn(); } catch (e) { stats.errors++; log(`${name} error:`, (e as Error).message); }
    setTimeout(run, everyMs);
  };
  void run();
}

async function main() {
  for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "WUMP_INGEST_SECRET", "COINGECKO_API_KEY", "HELIUS_API_KEY"]) {
    if (!process.env[k]) throw new Error(`missing env ${k}`);
  }
  state = await loadState();
  if (state.git_commit !== GIT || state.def_hash !== DEF_HASH) {
    log(`note: running commit ${GIT} def ${DEF_HASH.slice(0, 12)} (test started with ${state.git_commit} def ${state.def_hash.slice(0, 12)})`);
  }
  const used = await supaSelect<{ credits: number }>("wump_usage?src=eq.paper&select=credits").catch(() => []);
  cg.credits = used.reduce((a, r) => a + Number(r.credits || 0), 0);
  await refreshKey();
  await loadResolved();
  await refreshPooled(true);
  log(`wump-paper up: commit ${GIT} def ${DEF_HASH.slice(0, 12)} started_at ${state.started_at} wm ${state.shill_wm} cg paper=${cg.credits} wumpTotal=${cg.wumpTotal} acct=${cg.accountCalls} sample_mod=${state.sample_mod}`);
  loop("shills", 60_000, pollShills);
  loop("grads", 60_000, pollGrads);
  loop("pooled", 30 * 60_000, () => refreshPooled());
  loop("resolveC2", 2 * 60_000, resolveC2Due);
  loop("resolveK3", 10 * 60_000, resolveK3Due);
  loop("key", 10 * 60_000, refreshKey);
  loop("usage", 60_000, flushUsage);
  loop("health", 10 * 60_000, health);
}

main().catch((e) => {
  log("fatal", (e as Error).message);
  process.exit(1);
});
