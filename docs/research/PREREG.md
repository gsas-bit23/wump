# Wump method research — PRE-REGISTRATION

Written 2026-12-13 (UTC), **before any outcome metric (DEV, TEST or CONFIRM) was computed**.
Only pre-T0 / pre-outcome data had been fetched when this was committed: the graduation sampling frame, pre-T0 holder and wallet
histories for part of the frame, and frozen raw snapshots of the KOL/crowd tables. No hit rates, captures or Brier scores were computed.
The first Wump backtest (bt-2026-12-13-02-55) is known and motivates this study. Its published aggregates are the only outcome
information I have seen.

Protocol: (1) this file is committed → (2) DEV-only analysis and parameter tuning → (3) **FREEZE commit** (`FREEZE.md`, chosen
parameters + DEV results + any logged deviations) → (4) TEST evaluated once for all variants → (5) CONFIRM evaluated once for the
single best TEST variant per layer → (6) METHOD-RESULTS.md. TEST/CONFIRM outcome code paths refuse to run until FREEZE.md exists
in a commit. Bug fixes found during DEV are allowed. Each one is logged in FREEZE.md. Nothing is changed after TEST is opened, except
reporting.

---------------------------------------------------------------------------------------------------------------------------------

## A. Whale layer (decision layer)

### A1. Universe, T0, split (fixed; `data/whale_frame.json`, seed 20261213)
- Sampling frame: every succeeded tx signed by the pump.fun migration authority `39azUYFWPz3VHgKCf3VChUwbpURdCHRxjWVowf5jUJjg`
  in [2026-10-01, 2026-11-27) UTC (117,487 txs). Seeded shuffle → keep txs whose logs contain `MigrateV2` and that move exactly one
  non-WSOL mint (= a pump.fun → PumpSwap graduation), first 5,500 distinct mints in shuffled order.
- T0 = graduation time + Δ, with Δ = 24 h (p = 0.75) or 72 h (p = 0.25), drawn by a seeded RNG (seed+1).
- Test window = (T0, T0 + 7 d]. Every window ends ≤ 2026-12-07, before the data pull.
- Split by T0: DEV = T0 < 2026-10-28T11:27:18Z (2,750 tokens); TEST = T0 < 2026-11-14T03:05:48Z (1,650); CONFIRM = rest (1,100).
- Inclusion rules use **pre-T0 information only**:
  (i) ≥ 10 succeeded txs referencing the mint in [T0 − 6 h, T0) ("active at T0");
  (ii) ≥ 3 predicted holders with a computable level (variant-specific);
  (iii) evaluation needs ≥ 1 qualifying sell by the variant's predicted holders in the window. This rule is outcome-based but
  applies identically to the variant and its random baselines.
- Segments (secondary): market cap at T0 (price_T0 × 1e9 supply) < $100k / $100k–$1M / ≥ $1M; Δ = 24 h vs 72 h.
  Mid-caps/old tokens are out of scope (cost of holder reconstruction). This is a stated limitation.

### A2. Holders at T0 (no survivor bias; on-chain, as of T0)
Done with Helius `getTransactionsForAddress` (full txs, `blockTime < T0`):
1. Creator = fee payer of the mint's first tx. Bonding curve = largest owner in that tx. Pool = PumpSwap pool from the migration tx.
2. Discovery: every tx before T0 that moves ≥ 0.1 % of supply (1e12 raw) of the mint into or out of the curve or the pool. Owners'
   net flows → top 60 candidates (+ creator).
3. Exact: each candidate's own mint-filtered history before T0 (`tokenAccounts=balanceChanged`, `tokenTransfer.mint`). The absolute
   post-balances give the balance at T0. Swaps of the mint, priced from the pool-side counterparty, give cost basis and first buy.
4. **Base exclusion (all variants)**: account owned by an AMM/launchpad program, a known AMM authority, or ≥ 1,000 mint txs before T0
   (pool/bot-like). Top holders = the 20 largest T0 balances among the remaining candidates.
   Validation done before registration: on 2 DEV tokens with full mint histories (134k and 50k txs), the method reproduced
   balances exactly. Top-20 overlap was 19/20 on both. The missed holder in each case accumulated only via sub-0.1 % trades or
   transfers. This approximation is a stated limitation.

### A3. Wallet habits (strictly before T0)
Input: each holder's most recent 1,000 txs with `blockTime < T0` (Helius, `tokenAccounts=balanceChanged`), parsed into swaps
(pool-side execution price in USD; SOL/USD hourly from CoinGecko), excluding the target mint, quotes, LSTs and majors.
CoinGecko wallet-PnL aggregates are **not** used anywhere (they cannot be date-filtered).
Per past mint, an *exit episode* exists only if the first observed swap is a buy (so cost basis is observed), there is ≥ 1 later
sell, and buy and sell USD are each ≥ $5. For each episode:
- avg cost = Σ buy USD / Σ buy qty over buys before the last sell; first-buy price = price of the first buy;
  sell VWAP = Σ sell USD / Σ sell qty.
- **V1 multiple** = sell VWAP / avg cost. **V2 multiple** = sell VWAP / first-buy price. Both clipped to [0.01, 100].
- **Hold time** = volume-weighted mean sell time − first-buy time (hours, floor 1 minute).
Wallet summary: n = number of exits; med = median of log multiples; disp = sample SD of log multiples (n ≥ 2).
Option H (DEV-tuned): `all` exits, or `tp` = only exits with multiple ≥ 1.05.
Shrinkage: log m_W = (n·med + k·log prior)/(n + k), with k ∈ {1, 3, 10} (DEV-tuned). Prior = median log multiple over all exit episodes
of wallets in DEV tokens; for each option H, the prior is computed under the same H. Hold-time habit is shrunk the same way toward
the DEV median log hold time.

### A4. Predicted level for token X
Cost basis c_W = average buy price of W's buys of X before T0, from W's own mint history. Holders with no buy of X before T0
(tokens received only by transfer) have no level and are dropped from the predicted set.
- V0: L = c (breakeven). V1: L = c · m_W(V1). V2: L = first-buy price · m_W(V2).

### A5. Zones (hard)
Per holder: log-interval [log L − b, log L + b]. b = ln(1.05), ln(1.10) or ln(1.20) for fixed bands. The adaptive band is
b = k_a · σ_pre, with k_a ∈ {0.5, 1, 2, 3, 4} (DEV-tuned). σ_pre = SD of hourly log returns (gap-scaled) of CoinGecko PumpSwap
hourly closes fully inside [T0 − 24 h, T0); if fewer than 6 returns, the DEV median σ_pre is used.
Overlapping intervals merge into disjoint zones. Zone weight = sum of member weights; ties are broken by summed supply share.
Keep the Z heaviest zones, Z ∈ {1, 3, 5, ∞} (DEV-tuned). Weights: 1 per holder (unweighted variants), supply share (V4s), or
1/(disp + 0.1) (V4c).

### A6. Pre-declared variants (11, all in one Holm family)
| id | levels | holder set | band / geometry | weights |
|---|---|---|---|---|
| V0  | cost basis (breakeven) | base top-20 | adaptive k_a | equal |
| V1a | V1 (avg-cost multiple) | base | ±5 % | equal |
| V1b | V1 | base | ±10 % | equal |
| V1c | V1 | base | ±20 % | equal |
| V1d | V1 | base | adaptive k_a | equal |
| V2  | V2 (first-buy multiple) | base | adaptive k_a | equal |
| V4s | V1 | base | adaptive | supply share |
| V4c | V1 | base ∩ {n ≥ 3 exits, disp ≤ d_max} | adaptive | 1/(disp+0.1) |
| V5  | V1 | top-20 after base **and** V5 exclusions | adaptive | equal |
| V6 (FULL) | V1 | V5 set ∩ V4c filter | probability density (A7) | 1/(disp+0.1) |
| V7  | time: hold-time habit | base | time windows (A8) | equal |

V5 exclusions: program-owned account (getMultipleAccounts owner ≠ System Program); known CEX hot wallets (list in code); CEX
heuristic (≥ 200 distinct direct SOL counterparties in non-swap txs among the wallet's last 1,000 pre-T0 txs); dev (creator);
bundler (any buy of X in the creation slot or in the same slot as one of the creator's buys).
Controls (reported, **not** candidates, not in Holm): **P-pop** = V1d geometry with every holder's multiple set to the DEV population
prior (tests whether wallet-specific habits matter); **P-anchor** = the B2 baseline (zones near the T0 price).

### A7. V6 probability-weighted zone
f(x) = Σ_W w_W·N(x; log L_W, h²)/Σ w, with h = k6·σ_pre and k6 ∈ {0.5, 1, 2, 3} (DEV-tuned). Effective width
W_eff = 1/∫f² (exact for Gaussian mixtures). A uniform density over width W gives W_eff = W, so this matches the hard-zone case.
Capture_i = Σ_j v_j·f(x_j)·W_eff / Σ_j v_j. Random baseline: each component's centre is drawn independently and uniformly in
[log min, log max], with the same weights and h; capture uses each draw's own W_eff.

### A8. V7 time windows (time analog of ZSCL)
Predicted sell time per holder: t̂ = max(T0 + 0.5 h, first buy of X + shrunk median hold). Window = [t̂ − a, t̂ + a] with
a = max(1 h, b_t·hold), b_t ∈ {0.25, 0.5, 1} (DEV-tuned), clipped to (T0, T0 + 168 h]. Windows merge, then the Z heaviest are kept
(Z shared). Capture = share of the holders' qualifying sell USD volume executed inside the windows. Random: same widths, uniform
non-overlapping placement in (T0, T0 + 168 h]. Control: P-now = same widths placed at the start of the window.

### A9. Outcome (realized sells; Helius only)
For each predicted holder: its own mint-filtered history in (T0, T0 + 7 d] (`getTransactionsForAddress`,
`tokenAccounts=balanceChanged`, `tokenTransfer.mint = X`, ascending, ≤ 1,000 txs; truncation flagged).
A **qualifying sell** is a swap in which the holder's X balance falls and it receives SOL/WSOL/USDC/USDT. Execution price comes from
the pool-side counterparty, falling back to the holder's own quote delta. USD value ≥ $5. Volume v_j is in USD (SOL/USD hourly).
Transfers out are not sells; sells from other wallets after a transfer are not observed (limitation).
Price range [min, max] = min/max over (bodies, i.e. min/max(open, close), of CoinGecko hourly bars of the PumpSwap pool in the
window) ∪ (the variant's qualifying sell prices). If ln(max/min) < 0.02, the token is excluded for that variant.

### A10. Baselines
- **B1 (primary)**: 1,000 random zone sets per token and variant (seeded by hash(mint, variant)), with the same zone widths and count
  as the predicted zones. Placement is uniformly random and non-overlapping inside [log min, log max]: widths are permuted at random
  and gaps follow uniform spacings. If total width ≥ range, B1 capture = 1.
- **B2 (secondary / claim qualifier)**: the same, but the domain is [log p_T0 − X, log p_T0 + X], with X = σ_win·√168. σ_win = SD of
  gap-scaled hourly log returns of in-window bar closes; if fewer than 6 returns, σ_pre. If total width ≥ 2X, one block is centred
  on p_T0.
- For V7 the domain is time (A8). For V6, see A7.

### A11. Primary statistic — documented change to the suggested metric
The suggested per-token log-lift L_i = ln((Capture_i + ε)/(Baseline_i + ε)) with ε = 0.01 is **not null-calibrated**. A zone set
drawn exactly like the random baseline has E[L_i] ≪ 0, because captures are near-binary and Jensen's inequality applies. Example:
with B = 0.2 and ε = 0.01, a random zone scores exp(E[L]) ≈ 0.12×, not 1×. "Lift = exp(mean L)" therefore would not equal 1 under
no skill. It would penalise real but noisy skill and could not be compared with "1.0× = random". **Primary statistic instead:**
- **Lift = mean_i Capture_i / mean_i B1_i** (each held-out token weighted equally). This maps directly to the claim
  "X % of top-holder sell volume landed in zones vs Y % for random zones of equal width".
- 95 % CI: token-level percentile bootstrap, 10,000 resamples.
- One-sided p (H1: lift > 1): randomization test. Each null replicate draws, for every token, one of its 1,000 random zone sets and
  takes the mean capture; 10,000 replicates; p = (1 + #{null mean ≥ observed mean})/(10,001). This is exact under
  H0: "predicted zones are no better than a random zone set of equal widths".
- Also reported for every variant: the suggested L metric (mean L, exp(mean L), bootstrap CI), its null expectation
  mean_i E_r[L_r,i], and the calibrated log-lift mean_i(L_i − E_r[L_r,i]); the mid-rank percentile of Capture_i among its random
  draws (mean; H0 = 0.5); and B2 lift.

### A12. Decision rule (pre-registered)
**WIN** for whale variant v iff all hold on TEST:
(a) Holm–Bonferroni-adjusted randomization p < 0.05 across the 11 variants;
(b) lower 95 % bootstrap bound of lift ≥ 1.10;
(c) ≥ 100 TEST tokens with ≥ 1 qualifying sell for v;
and on CONFIRM, for the best TEST variant only (highest TEST lift among variants meeting a–c): one-sided randomization p < 0.05
**and** point lift ≥ 1.10. If no variant meets a–c, CONFIRM is still run once for the highest-lift TEST variant, for reporting.
The verdict is then NO WIN.
Anything else is "no meaningful edge".
Claim qualifiers (do not change the verdict, but limit the wording):
- "habit-based" wording requires the winner to beat P-pop (paired ratio of mean captures, bootstrap 95 % CI > 1);
- "beats naive near-price zones" wording requires B2 lift CI > 1.

### A13. DEV tuning procedure (DEV tokens only; objective = DEV B1 lift, ties → smaller mean total width)
S1: V1d over H × k × Z × k_a (2 × 3 × 4 × 5 = 120 combinations). These shared values carry over to all variants.
S2: V4c d_max ∈ {0.5, 1.0, 1.5, ∞}. S3: V6 k6 ∈ {0.5, 1, 2, 3}, using S2's d_max. S4: V7 b_t ∈ {0.25, 0.5, 1}.
No other free parameters. All choices and DEV results go into FREEZE.md before TEST.

### A14. Secondary (reported, not for the decision)
Wall reversal vs random: for zones whose lower edge is above p_T0, "touched" = any window bar high ≥ zone low. "Reversed" = in the
touch bar plus the next 3 bars, the low reaches ≤ 0.92 × zone low and no close is ≥ zone high. Random zones have the same widths and
are placed uniformly in [p_T0, max window high]. Report the rate ratio with a token bootstrap. Also: per-segment lifts; the time
analog for V7; controls.

---------------------------------------------------------------------------------------------------------------------------------

## B. KOL layer (per-KOL peak-time windows)
Data: frozen snapshot `data/kol_snapshot.json` (HitShit `outcomes` status = ok joined with `shills.ts`; 19,124 calls, 430 KOLs,
sha256 79dc9df3…). Target: y = log1p(time_to_peak_min) ∈ [0, D], with D = log1p(1440) (24 h outcome horizon).
- **No look-ahead**: for a call at time t by KOL c, the KOL history H is c's calls with ts ≤ t − 24 h (outcome already resolved). The
  pooled history P is all calls with ts ≤ t − 24 h. A call is eligible iff |H| ≥ 10.
- Split by call time: DEV < 2026-10-03T23:25:13Z ≤ TEST < 2026-12-08T14:37:06Z ≤ CONFIRM. Histories may use any earlier calls
  (expanding window).
- Variants (Holm family of 3): **K1** = window [q25(H), q75(H)]. **K2** = shortest interval containing ⌈n/2⌉ of H (HDR50).
  **K3** = width fixed to the pooled HDR50 width, placed to maximise coverage of the mixture λ·F_H + (1 − λ)·F_P, with λ = n/(n + n0)
  and n0 ∈ {5, 10, 20, 40} (DEV-tuned).
- Primary comparator: the **pooled-population window of the same width**, placed to maximise coverage of P.
  Hit = 1[y ∈ window]. Lift = hit rate(variant)/hit rate(pooled). 95 % CI from a KOL-clustered bootstrap (10,000). One-sided p from a
  KOL-cluster sign-flip permutation of per-KOL summed hit differences (10,000).
  Secondary: random windows of the same width (analytic coverage probability on [0, D]); peak-multiple accuracy (MAE of log1p(peak)
  using the per-KOL median vs the pooled median).
- **WIN**: Holm p < 0.05, lift lower bound ≥ 1.10, ≥ 100 TEST calls, and on CONFIRM (best variant) p < 0.05 and lift ≥ 1.10.

## C. Crowd layer (pump.fun graduates)
Data: frozen snapshot `data/crowd_snapshot.json` (POD `pod_graduations`, launchpad = pumpfun, p0 > 0, ret_1h not null; 2,308 rows,
sha256 a0cdba2d…). Label Y = 1[ret_1h > 0] (the existing "held 1 h" badge).
Split by graduated_at: DEV < 2026-12-09T03:29:00Z ≤ TEST < 2026-12-10T23:43:59Z ≤ CONFIRM. Training rows within 1 h before a cut are
embargoed.
- **C1 (POD features)**: log1p(ttg_s), log(mcap at graduation = p0·1e9), mayhem (null → 0), sin/cos of UTC hour of graduation.
- **C2 = C1 + on-chain features at graduation** (Helius, transfers of the mint into/out of the bonding curve with blockTime <
  graduated_at, ≥ 0.1 % of supply): number of distinct large net buyers; top-10 net-position share; creator net share; sniper share
  (net bought in the first 3 slots after creation); bundle share (net bought in the creation slot); log1p(large-transfer count).
- Model: L2 logistic regression on standardised features (train mean/SD). Missing values → train median + missing indicator.
  λ ∈ {0.01, 0.1, 1, 10, 100} chosen by 5-fold expanding-window time CV on DEV (log loss).
- TEST: fit on DEV. CONFIRM: refit on DEV + TEST with the frozen λ; only the best TEST model is evaluated.
- Metrics: Brier, **BSS vs the training base rate**, 95 % bootstrap CI (10,000), one-sided bootstrap p for BSS > 0, AUC,
  calibration by deciles. Holm over {C1, C2}.
- **WIN**: Holm p < 0.05, BSS ≥ 0.03, BSS lower bound > 0, and on CONFIRM BSS > 0 with p < 0.05.

## D. Budget, data hygiene, deviations
CoinGecko: research aim ≤ 35,000 credits (key monthly counter was 38,365 at start; stop at 107,760 = Wump 75k total). Helius:
Developer plan; research aim ≤ 6M credits, tallied locally in `cache/helius-usage.jsonl`. All raw data is cached under `cache/`
(gitignored). No mainnet transactions. Supabase is read-only except new `wump_research_*` tables. Any deviation from this file is
logged with its reason in FREEZE.md (if before TEST) or METHOD-RESULTS.md (if after). Negative results are reported plainly.
