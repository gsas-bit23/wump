# FREEZE — parameters and DEV results, committed BEFORE any TEST/CONFIRM outcome computation

PREREG commit: 24bc36e0287e62096b6e329a736d257aedec2445 (2026-12-13T03:42:02Z). This file and `FREEZE.json` are committed before
any TEST/CONFIRM outcome is fetched or computed. No TEST or CONFIRM window data had been fetched at this point:
`20_fetch_window.mjs` refuses to run for those splits until this file is committed.

## Frozen parameters (chosen on DEV by the pre-registered procedure, PREREG A13 / B / C)
- Whale shared (S1, V1d grid of 120): **H = all exits, k = 3, Z = 5, k_a = 4**. Ties at lift 0.848: Z = 5 vs ∞ and k = 1 vs 3 gave
  identical DEV lift. Tie-break by smaller mean width was equal too, so the first in grid order was kept.
- V4c d_max = ∞ (S2). V6 k6 = 3 (S3). V7 b_t = 0.25 (S4).
- DEV priors (from 290,474 pre-T0 exit episodes of DEV holder wallets): median log V1 multiple: all = −0.0884 (0.915×),
  tp = 0.2496 (1.28×). V2: all = −0.1059, tp = 0.2885. Median hold = exp(−1.123) h ≈ 20 min. Median σ_pre (hourly) = 0.139.
- KOL K3: n0 = 20. Crowd: λ(C1) = 100, λ(C2) = 10 (5-fold expanding time CV on DEV).

## DEV results (information only; not used for the decision)
Whale (409 active DEV tokens; 303 evaluable for V1-family): lift = mean capture / mean random-zone capture (B1).
| variant | n | DEV lift | 95% CI |
|---|---|---|---|
| V0 breakeven | 303 | 0.800 | 0.757–0.842 |
| V1a ±5% | 303 | 0.344 | 0.297–0.391 |
| V1b ±10% | 303 | 0.473 | 0.424–0.521 |
| V1c ±20% | 303 | 0.626 | 0.578–0.674 |
| V1d adaptive | 303 | 0.848 | 0.808–0.884 |
| V2 first-buy | 303 | 0.854 | 0.814–0.889 |
| V4s supply-wt | 303 | 0.848 | 0.808–0.884 |
| V4c consistency | 293 | 0.826 | 0.784–0.865 |
| V5 exclusions | 298 | 0.834 | 0.796–0.871 |
| V6 FULL density | 288 | 0.623 | 0.580–0.664 |
| V7 time windows | 303 | 3.99 | 3.35–4.79 |
| control P-pop | 303 | 0.837 | 0.796–0.876 |

DEV diagnosis:
- At T0 the top holders are mostly underwater. Median log(cost/p_T0) = +0.60, so cost basis is about 1.8× the T0 price.
- Predicted levels sit at median +0.44 log above p_T0. Realized holder sells sit at median +0.03 log, i.e. at the market.
- Only 36% of predicted levels fall inside the window's traded range. All price variants are *below* random. The S1 objective
  therefore selected the widest zones, where random capture saturates (B1 ≈ 0.985).
- V7: capture 0.324 vs uniform-random windows 0.081. However, the pre-registered P-now control (same total width at the start
  of the window) captures 0.394. The V7 "lift" is the generic fact that holders sell soon after T0, not a habit effect.

KOL DEV (6,610 eligible calls, 211 KOLs), lift vs pooled window of equal width: K1 0.99, K2 1.03, K3(n0 = 20) 1.11 [1.05, 1.18].
Crowd DEV CV log loss: C1 0.561, C2 0.513.

## Logged deviations / clarifications (all before TEST)
1. **V7 claim qualifier added**: wording for V7 that implies timing skill from habits requires beating P-now (paired ratio of
   mean captures, bootstrap 95% CI > 1). This mirrors the B2/P-pop qualifiers for price variants. P-now was already pre-registered
   as V7's control (A8). The pre-registered pass/fail rule is **unchanged** and will be reported as is.
2. Holder reconstruction typically yields ~20 positive-balance holders among the 60 discovered candidates. Some tokens have fewer
   than 20 top holders; rule (ii), ≥ 3 predicted holders, applies as registered.
3. Window history truncation (1,000 txs per holder): 3 of 5,522 DEV holder-windows. Kept, as registered.
4. KOL/crowd CONFIRM: only the best TEST variant/model is computed. The code enforces this: best = highest TEST lift/BSS.
5. No pipeline bug fixes were needed after looking at DEV outcomes. One unit-test expectation for the density width was corrected
   before any outcome data existed.
