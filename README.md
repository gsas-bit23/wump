# wump — know when callers dump

**When do callers dump + will it hold?**

**Live app: https://wump-chi.vercel.app** · free, no login, no wallet

**Wump** is a free Solana token analytics tool built for the Superteam **Long Tail** hackathon (**Analytics, Data & Media** track, CoinGecko API × Solana).

Paste any Solana token mint — or a pump.fun, DexScreener, GMGN, or GeckoTerminal link — to get two pre-registered, held-out validated signals plus live CoinGecko market & candlestick data:

1. **When do callers dump? (K3)** — Per-caller peak-timing windows shaded directly onto the CoinGecko candlestick chart for every tracked Telegram KOL who posted the token (*timing only; never peak size or price targets*).
2. **Will it hold? (C2)** — At-graduation 1 h hold odds for pump.fun graduates in the POD feed, displayed as **LOW / MED / HIGH** buckets using Helius pre-graduation bonding-curve features.

> **Data by [Coingecko API](https://www.coingecko.com/en/api)** · Free for everyone · No wallet required · Open read-only MCP endpoint

---

## How to use Wump

New here? Three steps:

1. **Paste a token.** Enter a Solana mint address, or a pump.fun, DexScreener, GMGN or GeckoTerminal link.
2. **Read the dials.** The **Dump Dial** shows each tracked caller's usual peak window and how long ago they posted. The **hold-odds gauge** shows LOW / MED / HIGH for a fresh pump.fun graduation.
3. **Look for the ★.** A ★ marks a high-confidence call.

**Who it helps / when to use it**

- **Before buying a shilled coin:** see when that caller's pumps usually peak and how long since they posted, so you know if you're late.
- **Already in?** See whether you're before, inside or after the caller's usual peak window to plan your exit.
- **Compare callers:** see whose pumps last and who dumps fast, from real history.
- **Fresh pump.fun graduation:** LOW / MED / HIGH hold odds; LOW is a warning sign (snipers, bundles, concentrated holders).
- **★ = high-confidence calls,** where it has been more accurate.
- **[/track](https://wump-chi.vercel.app/track) = a live, public record** of how it's actually doing.

More detail: the [docs](https://wump-chi.vercel.app/docs#how-to-use).

Free, no wallet. Improves odds, never guarantees. Not financial advice.

---

## Screenshots

"Dump Dial": a 270° log-time dial runs from the call (0) to 24 h after it. The landing story plays it on scroll using the real pooled peak times of all resolved KOL calls (~20k, live count). Token pages reuse it with each caller's real window and the real time since their call. More (mobile, `/accuracy`, `/docs`, share card): [docs/screenshots/](docs/screenshots/README.md).

| Landing (`/`) | KOL-called token (K3 caller dial + window band) |
|---|---|
| ![Wump landing](docs/screenshots/landing-desktop.png) | ![Wump KOL-called token](docs/screenshots/token-desktop.png) |

| Fresh pump.fun graduate (C2 hold gauge) | Live forward test (`/track`) |
|---|---|
| ![Wump graduate token](docs/screenshots/token-grad-desktop.png) | ![Wump track record](docs/screenshots/track-desktop.png) |

---

## How It Works

1. **Caller Timing Windows — K3**
   - Matches the token against public Telegram KOL calls in HitShit (`shills` × `outcomes`, 19,124+ resolved calls across 430+ KOLs; read-only). Each call's 24 h `time_to_peak` outcome is scored from CoinGecko on-chain OHLCV candles.
   - Computes the pooled HDR50 width `w` in `log1p(minutes)` across all resolved calls (`call ts ≤ now − 24h`) and shifts the window left edge for each KOL by maximizing `λ·F_KOL(window) + (1 − λ)·F_all(window)` with `λ = n / (n + 20)`. Callers with `n < 10` resolved calls receive the all-KOL window (labeled explicitly).
   - Plots the selected caller's window as a shaded time band on the `lightweight-charts` candlestick chart (`before / inside / after window`). Per-KOL peak size tested worse than the all-KOL median (`1.10×` MAE on CONFIRM) and is never shown.
   - Precomputed in Postgres (`wump_kol_ttp` + `wump_kv['kol_pooled_ttp_hist']`) and refreshed on demand (~0.5 s, throttled to ≤1/hour) via the guarded RPC `wump_refresh_kol_ttp` — no always-on worker needed.

2. **Graduation Hold Odds — C2 ("Will it hold?")**
   - Checks `pod_graduations` (read-only) for pump.fun graduation metadata (`ttg_s`, `p0`, `mayhem`, `graduated_at`, `curve`), where graduation price `p0` and the 1 h hold label come from CoinGecko post-graduation 1-minute OHLCV candles. Non-POD tokens show **`no data`**.
   - Fetches pre-graduation bonding-curve transfers (`≥ 0.1%` supply) and mint creation slot/creator via Helius `getTransactionsForAddress`, computing 10 on-chain + POD features (`large_buyers`, `top10_net_share`, `creator_share`, `sniper_share`, `bundle_share`, `large_tx_count`, etc.).
   - Scores `P(price 1h after graduation > graduation price)` with an L2 logistic regression (`λ = 10`, coefficients in `src/lib/crowd-model.json`) and displays calibrated buckets: **LOW** (`p < 0.18`), **MED** (`0.18–0.40`), **HIGH** (`p ≥ 0.40`). Computed once per mint and cached forever in `wump_crowd_features`.

3. **One-Line Verdict & Share Card**
   - Deterministic, zero-AI summary combining K3 caller timing + C2 hold odds, mirrored on the dynamic 1200×630 OG share card (`/t/[mint]/opengraph-image`), X share intent, and `/api/mcp`.

---

## How CoinGecko API is used

CoinGecko Analyst API (`https://pro-api.coingecko.com/api/v3`, server-side `x-cg-pro-api-key` only, 1 credit per REST call) powers Wump's live market stats, pool liquidity, candlestick charts, pool-link resolution, and both upstream ground-truth labels (HitShit KOL `time_to_peak` and POD graduation `p0` / 1 h hold labels). Every data screen displays **"Data by Coingecko API"**. Usage is tracked in `wump_usage` with an 80,000-credit hard cap guard.

| CoinGecko Endpoint | What It Powers | Credits |
|---|---|---|
| `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` | Live price, market cap, FDV, liquidity, 24 h volume, launchpad details, highest-liquidity pool & DEX | 1 / uncached token |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Live candlestick chart & volume (`15m`, `1h`, or `4h`) on which K3 windows are shaded | 1 / uncached token |
| `GET /onchain/networks/solana/pools/{pool}` | Resolves pasted DexScreener / GeckoTerminal pool URLs to base token mint | 0–1 (pool URLs only) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/{minute\|hour}` *(upstream HitShit & POD)* | Scores HitShit KOL 24 h `time_to_peak` outcomes (K3 target) and POD graduation `p0` + 1 h hold labels (C2 target) | 0 at request time |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute` *(live forward test worker)* | Scores every logged forward prediction: 15-min candles for K3 (24 h peak time), 1-min candles for C2 (1 h hold) | 1 per pool per resolver pass |
| `GET /onchain/networks/solana/tokens/{mint}/pools` *(live forward test worker)* | Pool for a token not yet cached by HitShit / POD | ≤ 1 per new token |
| `GET /key` | Monthly credit verification and budget monitoring | 0 |

Each uncached token report uses just **2 CoinGecko credits** (0 when cached for 20 minutes).

---

## How Solana is used

- **Helius `getTransactionsForAddress`** (Solana RPC, Developer plan): fetches the mint's earliest transaction (creator + creation slot) and paginated pre-graduation bonding-curve transfers (`direction: "out"` and `"in"`, `amount ≥ 1e12`, `blockTime < graduated_at`) to compute bundle, sniper, creator, and top-10 concentration features for C2 (~69 credits once per graduate, cached forever in `wump_crowd_features`).
- **Helius DAS (`getAsset`)**: authoritative on-chain SPL token metadata, supply, and creator-uploaded logo URIs (proxied via `/api/img` with IPFS fallbacks).
- **Pump.fun Graduations**: reads on-chain verified pump.fun → PumpSwap migrations from `pod_graduations`.

---

## Live Forward Test (`/track`)

**What:** since **2026-12-13 08:20 UTC (13:20 PKT)** a box worker (pm2 `wump-paper`, code in [`worker/paper/`](worker/paper/README.md)) logs a prediction for **every new KOL call** (K3 caller window) and **every new pump.fun graduation** (C2 hold odds) the moment it appears, before its outcome exists. It scores each one later from CoinGecko candles using the exact HitShit / POD label code.

**Why trust it:** predictions and outcomes are in two **append-only** Supabase tables (`wump_paper_predictions`, `wump_paper_resolutions`). Triggers block every UPDATE, DELETE and TRUNCATE, the public key is read-only, and `predicted_at` is stamped by the database. A C2 row that arrives after graduation + 1 h is rejected. Every row carries the git commit and a hash of the model and label code. Nothing is backfilled and nothing is sampled. Missing data is counted as "no data", never guessed.

**How to read `/track`:**
- **K3**: share of calls whose 24 h peak landed inside the caller's window, next to the **same-width all-KOL window** (the pre-registered baseline), plus the lift. Only calls by KOLs with ≥ 10 resolved calls are scored. For other KOLs the window equals the baseline.
- **C2**: **Brier skill score** vs always predicting the training base rate (27.2%), plus accuracy at p ≥ 50% next to the baseline's accuracy.
- Before results exist, the page shows "Collecting — N pending, first results at …". It shows no numbers until outcomes are in.
- **★ High-confidence only** (pre-registered selective rules, research `SELECTIVE-PREREG` 8773446 / freeze 899bd74, passed TEST + CONFIRM): K3 calls where the model's own window score is ≥ 0.62 (≥ 10 resolved calls), and C2 graduates with hold odds ≥ 0.50 (not the HIGH bucket). The live HC score is computed with the frozen functions (`src/lib/selective.ts`) from features stored at prediction time. It shows "collecting (n = …)" until 30 HC rows have resolved. The same rules drive the ★ badges on token pages.
  - Held-out result, K3-HC: high-confidence calls (23% of calls) caught the peak 64% vs 52% for a same-width baseline on 1,057 held-out calls (1.24×, 95% CI 1.11–1.43); confirmed 60% vs 46% on 409 later calls.
  - Held-out result, C2-HC: when the hold odds were ≥ 50% (15% of graduates), 72% held vs 30% of all graduates (105 held-out); confirmed 62% vs 23% (74 later).
  - Caveats: windows stay wide (timing placement, not precision); C2-HC rests on small n (confirm precision 95% CI 51–73%); TEST/CONFIRM all-call metrics had been seen before (honesty note in `/docs#hc`). The live test is the clean check.

---

## Accuracy (`/accuracy`) — Pre-Registered Results

All numbers come from static JSON ([src/data/method-results.json](src/data/method-results.json)) generated from the pre-registered research outputs. Protocol: [PREREG.md](docs/research/PREREG.md) (`24bc36e`, committed before any outcome metric) and [FREEZE.md](docs/research/FREEZE.md) (`1e83f69`, parameters tuned on DEV only before any TEST/CONFIRM evaluation).

| Feature | Held-Out TEST | Held-Out CONFIRM | Notes |
|---|---|---|---|
| **Caller Timing Windows (K3)** | 4,544 calls / 207 KOLs · **56.8%** vs 45.4% same-width pooled window → **1.25×** `[1.15, 1.37]`, Holm `p = 0.0003` | 1,376 calls / 130 KOLs · **54.6%** vs 43.4% → **1.26×** `[1.10, 1.44]`, `p = 0.0006` | Timing only (per-KOL peak size worse than pooled: MAE ratio `1.10`). |
| **Graduation Hold Odds (C2)** | 692 pump.fun grads · Brier **0.1776** vs 0.2112 base → **+15.9% BSS** `[9.6%, 22.0%]`, **AUC 0.704**, Holm `p = 0.0002` | 463 grads · Brier **0.1478** vs 0.1786 → **+17.2% BSS** `[8.8%, 25.1%]`, **AUC 0.739**, `p = 0.0002` | Shown as LOW (`< 0.18`) / MED (`0.18–0.40`) / HIGH (`≥ 0.40`) buckets. |

Parity checks verified against the research codebase:
- **K3 TS port** reproduces `4,544` TEST calls with exact hit rate **`0.568442`** (`scripts/verify-parity.mjs`).
- **C2 Helius feature pipeline** matches research features on 5 graduates with **`max abs diff = 0`** (`scripts/verify-crowd-features.mjs`).

We also tested whale-exit-based methods (pre-registered, 149 held-out tokens); they did not beat random baselines and were removed — details in `docs/research/`.

---

## Limits & Caveats

- **KOL windows are wide**: median K3 window on TEST runs ~25 min to ~9 h after posting; the proven edge is *placement*, not minute-level precision. Covers public Telegram KOL channels (HitShit dataset); X-only callers are not included.
- **Crowd training window**: C2 was trained on ~8 days of pump.fun graduations (`Dec 5–13, 2026`, 2,308 graduations, 1 h label) from one launchpad; the second-highest decile was over-confident on CONFIRM, which is why Wump displays LOW / MED / HIGH buckets rather than exact percentages.
- **Not financial advice**: all outputs describe tested past patterns with published error rates.

---

## Free & MCP (`/api/mcp`)

Wump is 100% free — no login, no wallet connection, no paid tiers, no BYOK. Per-IP SHA-256 rate limiting + 20-minute report caching + permanent C2 feature caching protect API credits.

Any AI agent can query Wump via its read-only Streamable HTTP MCP endpoint (`POST /api/mcp`, tool `token_report(mint)`):

```bash
curl -s -X POST https://wump-chi.vercel.app/api/mcp \
  -H 'content-type: application/json' \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "token_report",
      "arguments": { "mint": "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" }
    }
  }'
```

---

## Setup & Deployment

Requires **Node.js ≥ 22.18** (tests run TypeScript directly with `node --test`; built and tested on Node 24).

1. Install and check (works on a fresh clone with an empty `.env.local`; no keys are needed to typecheck, lint, test or build):
   ```bash
   git clone https://github.com/gsas-bit23/wump && cd wump
   cp .env.example .env.local
   npm ci
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```
2. To **run** it with data, fill `.env.local` (server-side only, never commit `.env*`):

   | Variable | Needed for | Notes |
   |---|---|---|
   | `COINGECKO_API_KEY` | run | CoinGecko Pro/Analyst key, sent only server-side as `x-cg-pro-api-key` |
   | `HELIUS_API_KEY` | run | C2 pre-graduation features (`getTransactionsForAddress`) + DAS token metadata |
   | `SUPABASE_URL`, `SUPABASE_ANON_KEY` | run | Supabase project holding the Wump tables **and** the read-only HitShit (`kols`, `shills`, `outcomes`) and POD (`pod_graduations`) tables |
   | `WUMP_INGEST_SECRET` | run | secret for the guarded write RPCs; store `sha256(secret)` in `private.wump_config (k='ingest_hash')` |
   | `WUMP_CREDIT_CAP` | optional | CoinGecko credit hard cap for the app (default 80,000) |
   | `NEXT_PUBLIC_SITE_URL` | optional | public base URL for canonical links / OG images (defaults to the Vercel production domain) |

   Without the Supabase keys the pages still render, but there is no KOL/graduation data; the HitShit and POD datasets live in our Supabase project, so the quickest way to judge the data is the live app.
3. Apply the Supabase migrations in order: `supabase/migrations/0001_wump_schema.sql`, `0002_k3_c2_port.sql`, `0003_paper_forward_test.sql`. (`0001` still creates three unused tables from the removed first-round layer: `wump_wallet_habits`, `wump_backtest_rows`, `wump_backtest_summary`.)
4. `npm run start` (or deploy to Vercel; `vercel.json` sets the Next.js framework).
5. **No always-on worker required for the app**: K3 pooled/per-KOL TTP histograms refresh inside Postgres via `wump_refresh_kol_ttp` (on demand, throttled to ≤ 1/hour, ~0.5 s), and C2 features compute on demand once per graduated mint and cache forever in `wump_crowd_features`. Optional warming: `npm run warm`. The live forward test is a separate worker, see [`worker/paper/README.md`](worker/paper/README.md).

---

## Built on HitShit and POD

Wump builds on our two earlier prototypes from this hackathon window: **[HitShit](https://github.com/gsas-bit23/hitshit)** (first commit `2026-12-12`) and **[POD — Pumped or Dumped](https://github.com/gsas-bit23/pumped-or-dumped)** (first commit `2026-12-13`). Both were created inside the 1–15 Dec build window, and this repo's first commit is `2026-12-13`, so everything here is hackathon work. Wump is entered on its own; what it reuses and what is new:

- **Reused (read-only data & copied UI/infra patterns)**:
  - Read-only Supabase tables from HitShit (`kols`, `shills`, `outcomes` — public Telegram KOL calls scored with CoinGecko OHLCV) and POD (`pod_graduations` — pump.fun graduations scored with CoinGecko 1m OHLCV).
  - Copied & adapted infra from POD: CoinGecko budget guard (`budget.ts`), Helius RPC wrapper (`helius.ts`), same-origin `/api/img` IPFS-fallback proxy, `CgBadge`, `lightweight-charts` integration and the token-logo fallback (`TokenLogo`). The UI, motion system and Dump Dial were redesigned in Wump.
- **Brand new in Wump**:
  - **Pre-registered empirical validation** ([docs/research/](docs/research/)): Holm-corrected DEV/TEST/CONFIRM evaluation with strict no-look-ahead discipline.
  - **K3 Shrunk Per-KOL Peak-Timing Engine** (`src/lib/kol-window.ts`, `src/lib/kol-timing.ts`, `wump_kol_ttp`, `wump_refresh_kol_ttp`).
  - **C2 At-Graduation Hold-Odds Model + Helius `getTransactionsForAddress` Feature Pipeline** (`src/lib/crowd-model.ts`, `src/lib/crowd-live.ts`, `wump_crowd_features`).
  - **Unified Token Report & K3 Chart Overlay** (`src/lib/token-report.ts`, `src/components/TokenChart.tsx`), dynamic OG share card, `/accuracy` dashboard, and free read-only MCP endpoint (`/api/mcp`).
  - **Live forward test** (`worker/paper/`, `/track`, migration `0003`) and the **Dump Dial** UI (`src/components/dial/`, `src/components/landing/`).

---

## License

[MIT](LICENSE)
