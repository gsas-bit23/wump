# Live paper-trading forward test (`wump-paper`)

Box worker (pm2 `wump-paper`) that logs a prediction **the moment** a new event appears, before its outcome exists,
and scores it later. Predictions and outcomes are append-only in Supabase.

| layer | event (source, SELECT only) | prediction (frozen code) | baseline | resolves | label (verbatim copy) |
|---|---|---|---|---|---|
| K3 | new row in HitShit `shills` (public Telegram calls), `ts` ≥ test start | `kolPeakWindow` (`src/lib/kol-window.ts`) on the KOL's resolved history at that moment (`ts ≤ now − 24h`, `wump_paper_kol_history`) + pooled histogram (`wump_kv.kol_pooled_ttp_hist`, refreshed ≤ hourly) | pooled-population window of the same width (`kolPeakWindow([], pooled)`), as pre-registered | call + 24h 20m | `computeOutcome(candles, t, 900)` from `outcome-core.mjs` (HitShit @ 658a2de, sha256 c4779a86…), 15-min CoinGecko OHLCV of `pickPool` pool. Hit = peak time inside the window (closed, log1p space) |
| C2 | new pump.fun row in POD `pod_graduations` with `p0` and `curve`, graduated after test start, predicted before graduation + 55 min | `crowdHeldProbability(crowdFeatures(...))` (`src/lib/crowd-model.ts`, features via `computeC2Features` in `crowd-live.ts`, Helius) | training base rate `CROWD_BASE_RATE` = 0.2717 | graduation + 65 min | POD `study.ts` @ 1e33e41 `entryPrice` / `priceAt` on 1-min OHLCV (`before = g + 3660`, `limit = 80`); held = `ret_1h > 0`. Brier for model and baseline |

- **Forward only**: events before the test start are never inserted. `predicted_at` is set by the database (`now()`);
  the insert RPC rejects C2 rows after graduation + 1h and K3 rows after call + 24h.
- **Append-only**: `wump_paper_predictions` / `wump_paper_resolutions` have triggers that raise on UPDATE, DELETE and
  TRUNCATE; anon has SELECT only; inserts only via `wump_paper_insert` / `wump_paper_resolve` (sha256-guarded secret).
- **Headline K3 score** uses calls with a per-KOL window (`n_history ≥ 10`, `k3_source = 'kol'`), the pre-registered
  eligibility rule. For other calls K3 equals the baseline window; they are stored but not scored.
- **Missing data** (`no_pool`, `no_data`, `late_data`) is counted separately, never guessed.
- **Raw features** (full KOL history, dispersion, coverage, rolling hit rate, C2 features) are stored with every
  prediction so a later, separately pre-registered selective rule can be applied without editing rows.
- **Provenance**: every row stores `git_commit` and `def_hash` (sha256 over the model + label files, listed in
  `wump_kv.paper_state.defs`).

## CoinGecko budget and sampling (decided before any outcome)
Estimate: ~2k KOL calls/day and ~200 eligible graduations/day. K3 needs ≤ 1 pools lookup per new token (0 if HitShit
already cached it) plus one 15-min OHLCV page per pool per resolver pass (one page covers every due call on that pool);
C2 needs one 1-min OHLCV page per graduation. Projection ≈ 3–4k credits/day → ~10k for 2.5 days, under the 25k
forward-test budget, so **no sampling** (`PAPER_SAMPLE_MOD = 1`, every event logged). If sampling were ever enabled it
is `sha256(mint) mod k == 0`, applied at prediction time to new events only. Guards: the worker stops new CoinGecko
calls at 25k forward-test credits or when the account-wide total (GET /key current_total_monthly_calls) reaches 400k as a safety backstop; the 25k cap counts only this worker's own credits (wump_usage src=paper); unresolved rows then stay
pending (shown as pending, never guessed).

## Run
`/workspace/wump-notes/paper-start.sh` (sources the secrets file outside the repo, starts pm2 `wump-paper`).
Parity check against HitShit/POD stored labels: `node worker/paper/parity-check.ts 6 6`.
