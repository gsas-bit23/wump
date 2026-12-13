# Wump — METHOD RESULTS (pre-registered backtest, 2026-12-13)

Research repo: `/workspace/wump-research` (local git). Protocol:
- `PREREG.md` committed **24bc36e** at 2026-12-13T03:42:02Z, before any outcome was computed.
- `FREEZE.md`/`FREEZE.json` committed **1e83f69** at 04:07:47Z with the DEV-tuned parameters, before any TEST/CONFIRM outcome was
  fetched or computed. The scripts refuse TEST/CONFIRM without this commit.
- TEST run once for every variant; CONFIRM run once for the best TEST variant per layer. Results committed in **704dc0e**; HANDOVER in **77e5416**.

All numbers below come from `results/*.json` (summary: `results/SUMMARY.json`).

## Verdict (plain)
| layer | pre-registered outcome | recommendation |
|---|---|---|
| **Whale sell zones (price)** | **NO WIN.** All 10 price variants are *below* random zones of equal width on TEST (0.33×–0.81×, all p = 1). | Do **not** claim whale sell levels. Reposition as a descriptive "holder exit-habit explorer" with honest accuracy. |
| **Whale timing (V7)** | **Passes the A12 rule as written** on TEST and CONFIRM (≈4× vs uniform-random time windows). It **fails** the claim qualifier frozen before TEST (FREEZE item 1): it is worse than its control, "same total width at the start of the window" (TEST 0.82× [0.74, 0.91], CONFIRM 0.86× [0.78, 0.94]). Per FREEZE, the qualifier limits the wording but does not change pass/fail. | The data supports only "top holders sell soon after the snapshot", and a naive window shows that better. It does **not** support habit-timed windows. No usable edge for the product: do not port V7. |
| **KOL peak-time window (K3)** | **WIN.** TEST 1.25× vs the population window of equal width [1.15, 1.37], Holm p = 0.0003. CONFIRM 1.26× [1.11, 1.44], p = 0.0006. | Port K3 (HANDOVER.md). Claim timing windows only; per-KOL peak *size* is worse than pooled, so don't claim it. |
| **Crowd odds (C2)** | **WIN.** TEST Brier skill +0.159 [0.096, 0.220], AUC 0.70, Holm p = 0.0002. CONFIRM +0.172 [0.088, 0.251], AUC 0.74, p = 0.0002. | Port C2 (HANDOVER.md), with a calibration caveat. |

## 1. Whale layer

### Design (summary of PREREG A)
- **Universe**: 5,500 random pump.fun → PumpSwap graduations (MigrateV2) between Oct 1 and Nov 27, 2026, seed 20261213.
- **Snapshot**: T0 = graduation + 24 h (75%) or + 72 h (25%). Inclusion required ≥ 10 txs in the 6 h before T0, i.e. active at T0.
  769 tokens qualified: 409 DEV, **209 TEST**, 151 CONFIRM. Split by T0: DEV < Oct 28 11:27Z ≤ TEST < Nov 14 03:05Z ≤ CONFIRM.
- **Holders at T0**: reconstructed on-chain from Helius, with no survivor bias. Large transfers into or out of the bonding curve and
  pool give candidates; each candidate's own pre-T0 history gives the exact balance at T0. On 2 tokens with full histories, overlap
  with the true top-20 was 19/20, and balances matched exactly.
- **Habits**: each holder's last 1,000 txs **before T0**, parsed into exit episodes. CoinGecko wallet-PnL aggregates were not used.
- **Outcome**: each holder's realized sells (swaps, USD ≥ $5) in (T0, T0 + 7 d], with execution price from the pool-side
  counterparty.
- **Metric**: capture = share of sell USD inside the zones. **Lift = mean capture / mean capture of 1,000 random zone sets** with
  the same widths, placed uniformly in the window's traded range. One-sided randomization p; Holm over 11 variants.
- **Change to the suggested metric (documented in PREREG A11)**: the suggested log-lift with ε = 0.01 is not null-calibrated. A
  random zone set scores about exp(E L) ≈ 0.12–0.97× instead of 1×. It is still reported below as "L".

### TEST results (frozen parameters: H = all exits, k = 3, Z = 5 zones, adaptive band = 4σ_pre, d_max = ∞, k6 = 3, b_t = 0.25)
| variant | n tokens | capture | random | **lift** | 95% CI | raw p | Holm p | B2 lift (near-T0 random) | pass |
|---|---|---|---|---|---|---|---|---|---|
| V0 breakeven (cost basis) | 149 | 0.715 | 0.918 | 0.778 | 0.710–0.846 | 1.00 | 1.00 | 0.805 | ✗ |
| V1a habit × cost, ±5% | 149 | 0.233 | 0.706 | 0.330 | 0.267–0.399 | 1.00 | 1.00 | 0.428 | ✗ |
| V1b ±10% | 149 | 0.418 | 0.826 | 0.506 | 0.435–0.578 | 1.00 | 1.00 | 0.583 | ✗ |
| V1c ±20% | 149 | 0.575 | 0.872 | 0.659 | 0.587–0.730 | 1.00 | 1.00 | 0.716 | ✗ |
| V1d adaptive band | 149 | 0.731 | 0.920 | 0.795 | 0.726–0.863 | 1.00 | 1.00 | 0.816 | ✗ |
| V2 first-buy multiple | 149 | 0.756 | 0.930 | 0.813 | 0.747–0.876 | 1.00 | 1.00 | 0.836 | ✗ |
| V4s supply-weighted | 149 | 0.731 | 0.920 | 0.795 | 0.727–0.863 | 1.00 | 1.00 | 0.817 | ✗ |
| V4c consistency-weighted | 128 | 0.744 | 0.954 | 0.780 | 0.709–0.850 | 1.00 | 1.00 | 0.810 | ✗ |
| V5 exclusions (CEX/program/dev/bundler) | 143 | 0.725 | 0.908 | 0.798 | 0.727–0.866 | 1.00 | 1.00 | 0.817 | ✗ |
| V6 FULL (density + V4c + V5) | 118 | 0.743* | 1.185* | 0.627 | 0.561–0.693 | 1.00 | 1.00 | 0.687 | ✗ |
| V7 time windows (hold-time habit) | 149 | 0.325 | 0.079 | **4.09** | 3.22–5.27 | 0.0001 | 0.0011 | — | ✓ by rule |
| control P-pop (population multiple) | 149 | — | — | 0.821 | 0.757–0.884 | 1.00 | — | 0.849 | control |

\*V6 uses density-weighted capture, which can exceed 1.
- Suggested L metric (V1d): exp(mean L) = 0.458, against a null expectation of 0.966. Calibrated: 0.474. Mean percentile of the
  predicted zones among random draws: 0.35 (0.5 = random).
- Habit-specific vs P-pop (paired): V1d 0.97 [0.93, 1.01], V2 1.00 [0.97, 1.04]. Wallet-specific habits add nothing over a
  population constant.
- Wall reversal (secondary): tiny samples (6–8 touched walls per variant), uninformative. For example V1d: 0.63 vs 0.56 random,
  ratio 1.12 [0.45, 1.79].
- Segments (secondary, small n): price variants are < 1 for mcap < $100k (n = 130; V1d 0.76). They are > 1 only in tiny segments
  ($100k–1M: n = 13, V1d 1.14; ≥ $1M: n = 6, 1.89). This is a hypothesis for a larger-cap follow-up, not a result.
- **CONFIRM** (V7 only, as pre-registered): n = 107, lift 3.98 [3.18, 5.09], p = 0.0001, so the rule holds. Control: V7 vs P-now
  = 0.86 [0.78, 0.94].

**Why the whale price zones fail** (DEV diagnosis, confirmed by the TEST numbers):
- At T0, 71% of top holders are underwater. Median cost basis is about 1.8× the T0 price.
- Habit levels (cost × habitual multiple) sit around 1.5× above the market. Holders actually sell around the market price
  (median log(sell/p_T0) ≈ 0.03).
- Only 36% of predicted levels even fall inside the 7-day traded range.

Post-hoc descriptive, not a test (629 tokens, $8.4M of top-holder sells):
- 32% of sell USD came in the first 24 h after the snapshot; 2.2% in the first hour.
- 22% of sell USD was sold below the seller's own cost.
- Only 6% was within ±10% of the T0 price.

## 2. KOL layer (per-KOL peak-time windows; HitShit data, 19,124 calls, 430 KOLs)
Target: time from call to the 24 h price peak (log scale). History = only calls whose 24 h outcome was resolved before the test
call; KOLs need ≥ 10 such calls. Comparator: the pooled-population window of the **same width**. Split by call time:
DEV < Oct 4 ≤ TEST < Dec 8 14:37Z ≤ CONFIRM.

| variant | TEST calls / KOLs | hit (variant) | hit (pooled, same width) | lift vs pooled | 95% CI (KOL-clustered) | p | Holm p | lift vs random | pass |
|---|---|---|---|---|---|---|---|---|---|
| K1 per-KOL IQR | 4,544 / 207 | 0.465 | 0.438 | 1.063 | 0.968–1.177 | 0.107 | 0.107 | 1.20 | ✗ |
| K2 per-KOL HDR50 | 4,544 / 207 | 0.367 | 0.306 | 1.199 | 1.077–1.350 | 0.0007 | 0.0014 | 1.41 | ✗ (CI < 1.10) |
| **K3 shrunk per-KOL window (n0 = 20)** | 4,544 / 207 | **0.568** | 0.454 | **1.253** | **1.153–1.372** | 0.0001 | **0.0003** | 1.36 | **✓** |

- **CONFIRM (K3)**: 1,376 calls / 130 KOLs. Hit 0.546 vs 0.434 pooled, **lift 1.258 [1.105, 1.435]**, p = 0.0006. **Holds.**
- K3's median window on TEST runs from about 25 min to about 9 h after the call. The windows are wide; what is gained is placement,
  not precision.
- Peak *size* (secondary): per-KOL median peak is **worse** than the pooled median on CONFIRM (MAE ratio 1.10). Do not show
  per-KOL "+X% peak" predictions.
- Supported claim: *"On 4,544 held-out calls by 207 KOLs, the KOL-specific window contained the actual 24 h peak 57% of the time,
  vs 45% for a same-width window built from all KOLs (1.25×); confirmed on 1,376 later calls (55% vs 43%)."*

## 3. Crowd layer (POD pump.fun graduations, 2,308 rows, label = price 1 h after graduation > graduation price)
Features are known at graduation:
- C1: time-to-graduate, mcap at graduation, mayhem flag, hour of day.
- C2: C1 plus on-chain features from Helius, using bonding-curve transfers ≥ 0.1% of supply before graduation: large net buyers,
  top-10 net share, creator share, sniper share, bundle share, large-transfer count.
Model: L2 logistic regression; λ chosen by time-series CV on DEV. Split by graduation time: DEV < Dec 9 03:29Z ≤ TEST < Dec 10 23:43Z
≤ CONFIRM, with a 1 h embargo.

| model | TEST n | Brier | Brier (train base rate) | **BSS** | 95% CI | p | Holm p | AUC | pass |
|---|---|---|---|---|---|---|---|---|---|
| C1 (POD features) | 692 | 0.1950 | 0.2112 | +0.077 | 0.047–0.105 | 0.0001 | 0.0002 | 0.663 | ✓ |
| **C2 (+ on-chain)** | 692 | 0.1776 | 0.2112 | **+0.159** | **0.096–0.220** | 0.0001 | 0.0002 | **0.704** | ✓ (best) |

- Train base rate 0.270; TEST rate 0.301.
- **CONFIRM (C2, refit on DEV + TEST)**: n = 463, Brier 0.1478 vs 0.1786, BSS **+0.172 [0.088, 0.251]**, p = 0.0002, AUC 0.739. Base rate 0.283 vs actual
  0.227. **Holds.**
- Calibration (CONFIRM deciles, predicted → observed): 0.06→0.07, 0.13→0.02, 0.15→0.24, 0.17→0.13, 0.20→0.11, 0.23→0.26, 0.26→0.21,
  0.33→0.22, 0.54→0.26, 0.70→0.74. The top decile is well calibrated; the second-highest decile is over-confident.
  Show the result as low/medium/high buckets rather than precise percentages.
- Supported claim: *"On 692 held-out pump.fun graduations, the at-graduation odds improved the Brier score by 16% over the base
  rate (AUC 0.70); confirmed on 463 later graduations (+17%, AUC 0.74)."*
- Caveat: POD data covers only Dec 5–13, 2026, about 8 days of one launchpad.

## 4. Look-ahead safeguards
- **Whale**:
  - T0 is fixed by rule; holders are rebuilt from on-chain balances as of T0, not from today's holder list.
  - Habits use only txs with blockTime < T0. The target mint is excluded from its own habits.
  - The DEV population prior and σ are frozen for TEST/CONFIRM. σ_pre uses only bars that closed before T0.
  - Outcome txs were fetched only after FREEZE for TEST/CONFIRM, and the code enforces this.
- **KOL**: a past call enters a history only after its 24 h outcome is resolved (ts ≤ t − 24 h). Pooled stats are computed the
  same way.
- **Crowd**: features come only from txs with blockTime < graduated_at. Splits are by time with a 1 h embargo. TEST is fit on DEV
  only.
- Splits were fixed in PREREG. Parameters were tuned on DEV only. CONFIRM was touched once, for the single pre-declared best variant.
- One later re-run of KOL TEST reproduced identical numbers deterministically; it only added window-in-minutes descriptives.

## 5. Limitations
- **Whale**:
  - Universe = fresh pump.fun graduates, 1–3 days after graduation. Mid-caps and old tokens were not tested.
  - Top-holder reconstruction is about 95% accurate (it misses holders who accumulated only via sub-0.1% trades or transfers).
  - Sells made after a transfer to another wallet or a CEX are not observed.
  - Habits come from each wallet's last 1,000 pre-T0 txs.
  - The CEX heuristic (≥ 200 SOL counterparties) is crude.
  - Prices come from pool-side deltas; multi-hop routes fall back to the wallet's own quote delta.
- **KOL**: HitShit outcomes use candle granularity for time_to_peak. Only Telegram KOLs are covered. Calls on the same token are
  correlated; the CI is clustered by KOL, not by token.
- **Crowd**: only 8 days of data, one launchpad, one label (1 h). The on-chain features are proxies; for example, "shares" are net
  flows from large transfers and can exceed 100%.

## 6. Usage
- **CoinGecko**: monthly counter 38,365 at research start → 41,561 at the end = **+3,196 credits** (this research logged 1,542 CG
  calls; the rest is other Wump activity). Wump total = 41,561 − 32,760 = **8,801**. The research aim was ≤ 35k.
- **Helius**: about **1.83M credits** (Developer plan, 10M/month):
  - pre-T0 holders and wallets: 1.52M
  - crowd features: 0.16M
  - outcome windows: 0.10M
  - frame and probes: about 0.05M
- **Supabase**: SELECT only, from the snapshots; no tables written. No mainnet txs. No deploys or posts.

## 7. Recommended positioning
- **Whale map**: "Past exit habits of today's top holders — descriptive, not a forecast." Show the honest backtest result: price
  zones did not beat random (0.8× random on 149 held-out tokens). Useful descriptive facts to show instead:
  - who is underwater (71% of top holders at T0);
  - cost-basis distribution;
  - who sold soon after snapshots historically.
- **KOL** (port K3): "This KOL's calls usually peaked between A and B after posting." Accuracy line: 57% vs 45% for a generic window,
  tested on 4.5k held-out calls.
- **Crowd** (port C2): "Odds this graduate held its graduation price 1 h later: low / medium / high." Brier skill +16–17% vs base rate
  on held-out graduations.
- Port details: `/workspace/wump-research/HANDOVER.md`.

## 8. Final verification (2026-12-13, before the verdict)
- Pre-T0 fetch was complete for every split: notFetched = 0 and missingWindow = 0 in DEV, TEST and CONFIRM (`loadStats`). Most
  frame tokens were inactive at T0 by the pre-T0 rule (frame → qualifying: 2,750 → 409; 1,650 → 209; 1,100 → 151).
- Deterministic re-runs from cache only (no API calls), with the frozen parameters:
  - `32_whale_eval TEST`: byte-identical to the committed `whale_TEST.json`.
  - `50_crowd TEST/CONFIRM`: byte-identical.
  - `40_kol TEST/CONFIRM`: every metric is identical. The only diffs are run time, plus two descriptive fields that newer reporting
    code adds to CONFIRM: K3 median window 8 min → 3.9 h; 7% of windows start at the call. The committed files were kept as run.
- Holm check: V7 raw p 1e-4 × 11 = 0.0011, matching the file. Unit tests pass: engine 6/6, port 5/5.
- Port parity: K3 via the TS port reproduces 4,544 TEST calls with hit 0.568442, the same as the research code. Crowd feature parity
  max abs diff = 0.
- `run_all.sh` fix: `node --test tests/` fails on Node 24 because it reads the directory as a module path, and `set -e` then aborts
  the whole script at the first step. It now runs `node --test tests/*.test.mjs`. This changes no results.

## FINAL VERDICT: WIN
All pre-registered runs are done, including CONFIRM, which was touched once per layer. Under the rules fixed in PREREG (24bc36e) and
FREEZE (1e83f69):
- **KOL K3 — WIN, port it.** Claim: *"On 4,544 held-out calls by 207 KOLs, the KOL-specific window contained the actual 24 h peak 57%
  of the time, vs 45% for a same-width window built from all KOLs (1.25×, 95% CI 1.15–1.37, Holm p = 0.0003). Confirmed on 1,376
  later calls: 55% vs 43%, 1.26× [1.11, 1.44]."* Claim timing only; do not claim per-KOL peak size.
- **Crowd C2 — WIN, port it.** Claim: *"On 692 held-out pump.fun graduations, the at-graduation odds improved the Brier score by 16%
  over the base rate (95% CI 10–22%, AUC 0.70). Confirmed on 463 later graduations: +17%, AUC 0.74."* Show low/medium/high buckets.
  Caveat: 8 days of data from one launchpad.
- **Whale sell zones (price), the layer the first backtest tested — NO WIN.** All 10 variants were below random zones of equal width
  on 149 held-out tokens (0.33×–0.81×). Wallet habits add nothing over a population constant. Position the whale map as a
  descriptive "holder exit-habit explorer", not a forecast.
- **Whale V7 timing passes A12 as written** (TEST 4.09× on 149 tokens; CONFIRM 3.98× on 107). It fails its frozen claim qualifier:
  0.82×/0.86× vs "same width right after the snapshot". The only supported statement is *"on 149 held-out tokens, 32% of top-holder
  sell volume fell in the predicted time windows vs 8% for random windows of equal total width"*, and naive windows right after the
  snapshot catch 39%. Not a habit edge and not ported.
- Engine changes, request-time data and credit cost for K3 and C2: `/workspace/wump-research/HANDOVER.md` (0 CoinGecko credits per
  map).
