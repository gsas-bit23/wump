# HANDOVER — wiring the winning methods into /workspace/wump

Two layers passed the pre-registered test (TEST + CONFIRM): **KOL K3** and **crowd C2**. The whale layer did **not**; keep the
claims freeze for whale sell levels and timing. Full numbers are in `/workspace/wump-notes/METHOD-RESULTS.md`.

## Files to copy (pure TS, no I/O)
| from (research) | to (app) |
|---|---|
| `port/kol-window.ts` | `src/lib/kol-window.ts` |
| `port/crowd-model.ts` + `port/crowd-model.json` | `src/lib/crowd-model.ts` + `src/lib/crowd-model.json` |
| `port/kol-window.test.ts`, `port/crowd-model.test.ts` | `tests/` (adjust import paths; uses `node:test`. Port to the app's runner if different) |

`crowd-model.ts` imports JSON with `import model from "./crowd-model.json" with { type: "json" }`. In Next.js/TS, use
`resolveJsonModule` (already standard) and drop the `with` clause if the bundler complains.

Parity checks run in research:
- `port/verify-parity.mjs`: the TS K3 reproduces the research TEST hit rate exactly (4,544 calls, 0.568442).
- `port/verify-crowd-features.mjs`: TS features equal the research features on re-fetched graduations (max abs diff 0).

## 1. KOL peak-time window (K3)
**What it computes.** For a KOL's call, the window after posting in which the 24 h price peak most likely falls. The width equals
the population's 50% window. The placement blends the KOL's own history with the population: λ = n/(n + 20), where n = the KOL's
resolved calls. Requires n ≥ 10; otherwise the window is the population window (`source: "pooled"`).

**API.**
```ts
import { pooledHistogram, kolPeakWindow } from "./kol-window";
const pooled = pooledHistogram(allResolvedTtpMinutes);      // all KOLs, calls with ts <= now - 24h
const win = kolPeakWindow(thisKolResolvedTtpMinutes, pooled); // { startMin, endMin, source, nHistory, lambda }
// window in wall-clock time = shill ts + startMin..endMin minutes
```

**Data needed at request time** (Supabase only, **0 CoinGecko / 0 Helius credits**):
- the time_to_peak_min list of each KOL that called this mint, using only calls with `shills.ts <= now() - 24h`
  (from `outcomes` status = ok joined with `shills`);
- the pooled histogram over all such calls.

Recommended: a nightly or hourly job writes these to Wump-owned storage, for example
- `wump_kv['kol_pooled_ttp_hist']` = an int array of 1,441 counts, and
- a new table `wump_kol_ttp(channel text primary key, ttp int[], updated_at timestamptz)`.
Total size is ~19k ints. Don't query 19k outcome rows per request.

**Engine changes in `src/lib/kol-timing.ts`**:
- Replace the shrunk p25/p75/median window (`windowStartSec/windowPeakSec/windowEndSec`) with `kolPeakWindow(...)`:
  `windowStartSec = shillTsSec + startMin*60`, `windowEndSec = shillTsSec + endMin*60`. The "peak" marker can be the window midpoint
  in log time: `expm1((log1p(startMin) + log1p(endMin))/2)`.
- **Remove per-KOL peak-size predictions** (`medPeakRet`, `projectedPeakPriceUsd`, "+X% peak"). On CONFIRM they were worse than the
  population median (MAE ratio 1.10). The per-KOL 24 h return was not tested; keep it descriptive or drop it.
- `usedPrior` → `win.source === "pooled"`.

**Allowed claim.** "This KOL's past calls usually peaked between {start} and {end} after posting." Accuracy line for /accuracy:
"Tested on 4,544 held-out calls (207 KOLs): the KOL-specific window caught the actual 24 h peak 57% of the time vs 45% for a
same-width window built from all KOLs (1.25×, 95% CI 1.15–1.37). Confirmed on 1,376 later calls (55% vs 43%)."
Windows are wide (median ≈ 25 min → 9 h), so show them as a band, not a point.

## 2. Crowd "held 1 h" odds (C2)
**What it computes.** P(price 1 h after graduation > graduation price) for a pump.fun graduate, from features known **at
graduation**. L2 logistic regression; coefficients in `crowd-model.json`, refit on all 2,308 POD graduations with the frozen λ = 10.

**API.**
```ts
import { crowdFeatures, crowdHeldProbability, curveRowsFromTxs, CROWD_BASE_RATE } from "./crowd-model";
const rows = curveRowsFromTxs([...outTxs, ...inTxs], mint, curve);   // dedupes by signature
const p = crowdHeldProbability(crowdFeatures({ ttgS, p0Usd, mayhem, graduatedAtSec, creator, createSlot, curveTransfers: rows }));
```

**Data needed at request time:**
- POD row from `pod_graduations` (SELECT): `ttg_s`, `p0`, `mayhem`, `graduated_at`, `curve`. 0 credits.
- Helius (new helper in `src/lib/helius.ts`, method `getTransactionsForAddress`; Developer plan):
  1. creator + creation slot: `getTransactionsForAddress(mint, {transactionDetails:"full", encoding:"json",
     maxSupportedTransactionVersion:1, limit:1, sortOrder:"asc", filters:{status:"succeeded"}})`. Creator = `accountKeys[0]`;
     createSlot = `slot`. 10 credits.
  2. curve transfers, twice (direction `"out"` and `"in"`): `getTransactionsForAddress(curve, {transactionDetails:"full",
     encoding:"json", maxSupportedTransactionVersion:1, limit:1000, sortOrder:"asc", filters:{status:"succeeded",
     blockTime:{lt: graduatedAtSec}, tokenAccounts:"balanceChanged", tokenTransfer:{mint, direction, amount:{gte:1e12}}}})`.
     Paginate with `paginationToken`. ≥ 10 credits each.
  - Measured cost: **≈ 69 Helius credits per graduate on average, 0 CoinGecko credits.** Features never change after graduation,
    so cache the result per mint forever (e.g. a `wump_crowd_features` table or `wump_maps`).
- If the POD row is missing (`p0` unknown), keep the existing cohort badge or show "no data". Do not call CoinGecko for this.

**Engine changes in `src/lib/crowd.ts`**: when the mint is a pump.fun graduate with a POD row, set the badge from
`crowdHeldProbability`. Keep the existing cohort table only as a fallback.

**Display** (calibration is good at the extremes but not mid-range, so use buckets): **low** p < 0.18, **medium** 0.18–0.40,
**high** ≥ 0.40. Base rate 27%. These thresholds are a display choice, not part of the tested claim; the tested claim is the Brier/AUC line below. Label: "odds it held its graduation price 1 h later, judged at graduation". For tokens older than 1 h,
the outcome already happened; show the odds as "at graduation, the model said …", not as a forecast.

**Allowed claim / accuracy line.** "Tested on 692 held-out pump.fun graduations: Brier score 16% better than the base rate
(AUC 0.70). Confirmed on 463 later graduations (+17%, AUC 0.74)." Caveat: trained on 8 days of graduations (Dec 5–13, 2026);
re-evaluate as POD data grows.

## 3. Whale layer — no engine change
- Don't change the whale defaults to any tested variant. All price variants were below random (best 0.81×).
- V7 (holding-time windows) passed only against a naive uniform baseline and was **worse** than "same width at the snapshot start".
- Keep the claims freeze. Suggested descriptive copy: "Past exit habits of today's top holders — not a prediction. Backtest: price
  zones did not beat random (0.8× on 149 held-out tokens)."
- Optional descriptive facts that are cheap from data you already have:
  - share of top holders underwater vs their cost (71% at the backtest snapshots);
  - holder cost-basis bands.

## Per-map credit cost after the port
| component | CoinGecko | Helius | Supabase |
|---|---|---|---|
| KOL K3 window | 0 | 0 | 2 small reads (kv + kol_ttp rows) |
| Crowd C2 odds | 0 | ≈ 69 once per graduated mint (cached forever) | 1 read (pod_graduations) |
| Whale map | unchanged | unchanged | unchanged |
