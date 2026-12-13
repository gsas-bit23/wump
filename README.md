# wump — past exit habits of Solana's top holders

**Wump** is a free Solana holder-history analytics tool built for the Superteam **Long Tail** hackathon (**Analytics** track, CoinGecko API × Solana).

Paste any Solana token mint — or a pump.fun, DexScreener, GMGN, or GeckoTerminal link — to inspect **where today's top holders took profit on past tokens (their own history)**, overlaid on one candlestick chart with **KOL past-call patterns** and **pump.fun graduation history**.

> **Historical — not a prediction or financial advice.** Our first reproducible backtest (`/accuracy`) found **no edge vs random so far** (habit-cluster sell-vol `0.85x` vs random, KOL timing `1.00x`, crowd BSS `+1.1%`). We treat all outputs as descriptive historical context while testing better methods.

> **Data by [Coingecko API](https://www.coingecko.com/en/api)** · Free for everyone · No wallet required · Open read-only MCP endpoint

![Wump Home](docs/screenshots/home-desktop.png)

---

## Screenshots (Real Solana Tokens)

| Live Holder History (`$PUNCH` — all 3 layers) | Dynamic Share Card (`/t/[mint]/opengraph-image`) |
|---|---|
| ![Wump Token Sell Map](docs/screenshots/token-desktop.png) | ![Wump Share Card](docs/screenshots/share-card.png) |

| Published Backtest (`/accuracy`) | Mobile View (`390px`) |
|---|---|
| ![Wump Accuracy Backtest](docs/screenshots/accuracy-desktop.png) | ![Wump Mobile](docs/screenshots/token-mobile.png) |

---

## How It Works

1. **Past Exit Habits of Today's Top Holders (Lead Layer)**
   - Pulls the top 40 holders with cost-basis details (`top_holders?holders=40&include_pnl_details=true`). Rows with `average_buy_price_usd = null` (CEX hot wallets, LP pools, treasuries) are filtered out. On CEX-heavy mid-caps with `< 6` PnL-tracked holders, active holding traders from `top_traders?sort=unrealized_pnl_usd_desc` supplement the list.
   - Calls Helius Solana RPC `getMultipleAccounts` in a single batch to drop non-EOA program vaults, PDAs, and AMM escrows.
   - Profiles each remaining holder via CoinGecko `/onchain/wallets/{addr}/pnl?networks=solana&sort=total_buy_usd_desc&per_page=100` (sorting by buy USD eliminates winner-selection bias). Stablecoins, SOL/LSTs, and the queried token mint itself are excluded.
   - Computes each wallet's median profitable take-profit multiple (`average_sell_price_usd / average_buy_price_usd` on closed exits `≥ 1.05x`), plus overall exit median and "rides to zero" rate. Wallets with `< 3` profitable exits shrink via Empirical Bayes toward the observed population prior across all cached wallets. Wallet habits are cached 7 days in Supabase (`wump_wallet_habits`).
   - Maps each holder's entry cost × past median profit multiple (`avg_buy_price_usd × habit_multiple`), flags levels already at or below spot as **`AT/BELOW SPOT`**, and groups the rest in USD-weighted log-price space into 3–5 historical clusters compared against pool liquidity.

2. **KOL Past-Call Pattern (Supporting Layer)**
   - Reads tracked calls from our public-Telegram dataset (`kols`, `shills`, `outcomes` — 493 channels, 87,000+ calls, 19,088 scored 24h outcomes).
   - Computes each caller's historical p25 / median / p75 `time_to_peak_min`, median peak return, and median 24h return (materialized in `wump_kol_timing`, shrinking to the global prior of 45 min / +36.8% peak / -45.1% 24h when `n < 10`) and plots call timestamps & typical past peak timing markers on the chart.

3. **Pump.fun Graduation History (Fresh `<48h` Only)**
   - Reads POD's on-chain verified `pod_graduations` study (2,275+ pump.fun graduates, materialized in `wump_crowd_odds`) bucketed by age (`0-1h`, `1-6h`, `6-48h`) × graduation market cap (`<30k`, `30k-60k`, `60k-150k`, `>150k`) to show the historical share of similar launches that stayed above graduation price.

4. **One-Line Historical Summary**
   - Deterministic, zero-AI descriptive summary combining all active layers, e.g.:
     > *"Top holders' past exits cluster at ~1.24x their entry (+17% from here, 2.99% supply) · KOL past-call pattern: median peak ~2h 32m around +39% · 7% of similar past grads held · historical pattern, not a forecast"*

---

## How CoinGecko API Is Used

All market, holder, wallet PnL, candle, and backtest trade data is powered by the **CoinGecko Analyst API** (`https://pro-api.coingecko.com/api/v3`, server-side `x-cg-pro-api-key` only, 1 credit per REST call). Every data screen attributes **"Data by Coingecko API"**. Usage is tracked in `wump_usage` with a hard 80,000-credit project budget guard.

| CoinGecko Endpoint | Purpose in Wump | Credits / Map |
|---|---|---|
| `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` | Live price, FDV, liquidity, 24h volume, launchpad details, and highest-liquidity pool | 1 |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders?holders=40&include_pnl_details=true` | Top 40 holders with balance, % supply, and average buy price (Beta) | 1 |
| `GET /onchain/networks/solana/tokens/{mint}/top_traders?traders=50&sort=unrealized_pnl_usd_desc` | Fallback active holding whales on CEX-heavy mid-caps | 0–1 |
| `GET /onchain/wallets/{addr}/pnl?networks=solana&sort=total_buy_usd_desc&per_page=100` | Unbiased per-wallet past exit multiples & rides-to-zero rate (cached 7 days in Supabase) | 0–22 (~3–5 warm) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Price candlesticks & volume for the sell-map chart (`15m`, `1h`, or `4h`) | 1 |
| `GET /onchain/networks/solana/pools/{pool}` | Resolves pasted DexScreener / GeckoTerminal pool URLs to base token mint | 0–1 |
| `GET /onchain/networks/solana/pools/{pool}/trades/range` | Backtest only: real non-anomalous sell trades for wall-clustering validation | Backtest job |
| `GET /onchain/networks/solana/trending_pools` & `/pools` | Backtest only: candidate Solana token sampling across cohorts | Backtest job |
| `GET /key` | Monthly credit verification and budget monitoring | 0 |

---

## How Solana Is Used

- **Helius DAS (`getAsset`)**: Resolves authoritative on-chain Solana token metadata, decimals, supply, and creator-uploaded logo URIs (served via our same-origin `/api/img` IPFS-fallback proxy).
- **Helius Solana RPC (`getMultipleAccounts`)**: Batch-verifies top-holder accounts on mainnet to filter out program-owned accounts, PDAs, bonding curves, and AMM vaults (retaining System Program trader wallets).
- **Solana On-Chain Holder & Pump.fun Graduation Data**: Profiles Solana SPL token holders, DEX pools, and on-chain verified pump.fun curve-to-AMM graduations (`pod_graduations`).

---

## Accuracy (`/accuracy`) — Real, Reproducible Backtest

**So far: no edge vs random.** We're testing better methods; results will be published here and on `/accuracy`.

All metrics below come directly from Supabase (`wump_backtest_summary`, run `bt-2026-12-13-02-55`, SHA-256 `97f4edf932ca3b5bc1e9bf3b362fad07a0ddd0f94af309eb0faaa6d2be813019`) and are published live on `/accuracy` as-is. Zero fabricated numbers.

| Layer | Sample | Metric | Model | Baseline | Lift / Skill (95% CI) |
|---|---|---|---|---|---|
| **Holder Exit-Habit Clusters** | **82** Solana tokens (430 scanned; 40 pump.fun grads, 30 KOL-shilled, 8 trending, 4 mid-caps; 110 in-range clusters) | Post-T sell volume within `±5%` of in-range clusters vs 20 random draws in same trade range | **22.6%** | 26.7% | **0.85x** `[0.71x, 0.99x]` |
| **Habit-Cluster Reversals** | Same 82 tokens (`90.0%` touch rate) | Price stall/reversal (`-8%` pullback without `+12%` breakout in 3 bars) | **67.7%** | 68.5% | **0.99x** `[0.91x, 1.11x]` |
| **KOL Past-Call Pattern** | **7,636** out-of-sample calls (chronological 60/40 split over 19,088 scored outcomes) | Peak inside historical `[p25, p75]` IQR window vs global IQR; median `\|time error\|` | **51.8%** (`44m` err) | 51.9% (`41m` err) | **1.00x** `[0.99x, 1.00x]` |
| **Graduation History Calibration** | **915** out-of-sample pump.fun graduations (chronological 60/40 split over 2,275 grads) | Out-of-sample Brier score (lower is better); monotonic calibration across all 4 mcap buckets | **0.1904** | 0.1925 | **+1.1% BSS** (`<30k`: 27%/24%, `30–60k`: 25%/31%, `60–150k`: 40%/45%, `>150k`: 55%/57%) |

Reproduce anytime via `npm run backtest` ([scripts/backtest.mjs](scripts/backtest.mjs)).

---

## Limits & Caveats

- **Survivor & look-ahead bias in whale backtest**: CoinGecko's `/top_holders` returns *current* holders (survivors who still hold today), not historical snapshots at freeze time `T`, and `/wallets/{addr}/pnl` aggregates lifetime closed trades without per-token close timestamps. We exclude the evaluated token mint from each wallet's habit calculation, and this survivor effect likely explains why realized sell volume around *current* holders' walls scores `0.85x` vs random (wallets that already dumped into the post-T window exited `top_holders`).
- **Beta endpoint coverage**: `top_holders` (Beta) returns null `average_buy_price_usd` for CEX hot wallets, LP vaults, and transfer-funded wallets.
- **Average-price proxy**: `average_sell_price_usd / average_buy_price_usd` averages partial exits and cannot track coins transferred to a secondary wallet before selling.
- **KOL provenance**: KOL timing uses public Telegram channel posts (`t.me/s`, 493 channels); X-only callers are not included.

---

## Free & MCP (`/api/mcp`)

Wump is 100% free with no login, no wallet connection, no paid tiers, and no BYOK. Per-IP SHA-256 rate limiting + 20-minute map caching + 7-day wallet-habit caching protect API credits.

Any AI agent can query Wump via its read-only Streamable HTTP MCP endpoint (`POST /api/mcp`, tool `sell_map(mint)`):

```bash
curl -s -X POST https://<your-wump-host>/api/mcp \
  -H 'content-type: application/json' \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "sell_map",
      "arguments": { "mint": "9PjVeywZNMR8prDYZy29eDxeQdEcsP52dwXyKi6LEZMc" }
    }
  }'
```

---

## Setup & Deployment

1. Copy `.env.example` to `.env.local` and fill in your server-side keys (never commit `.env*`):
   ```bash
   cp .env.example .env.local
   ```
2. Apply `supabase/migrations/0001_wump_schema.sql` to your Supabase project and insert `sha256(WUMP_INGEST_SECRET)` into `private.wump_config (k='ingest_hash')`.
3. Install, test, and run locally:
   ```bash
   npm install
   npm test
   npm run typecheck
   npm run build
   npm run start
   ```
4. **Hosting**: Map computation runs on-demand inside Vercel serverless route handlers backed by Supabase caching, so the web app requires **no always-on worker**. If you want to schedule periodic `npm run backtest` or `npm run warm` jobs in the cloud, Render Cron Jobs, Koyeb free web/worker services, or Northflank Sandbox can run the Node scripts on a schedule.

---

## Built on HitShit and POD

Wump builds on our two earlier prototypes from this same hackathon window (**HitShit**, first commit `2026-12-12`; **POD — Pumped or Dumped**, first commit `2026-12-13`):

- **Reused (read-only data & copied UI/infra patterns)**:
  - Read-only Supabase tables from HitShit (`kols`, `shills`, `outcomes` — public Telegram posts) and POD (`pod_graduations`).
  - Copied & adapted infrastructure patterns from POD: CoinGecko credit budget guard (`budget.ts`), Helius RPC wrapper (`helius.ts`), same-origin `/api/img` IPFS-fallback proxy, `CgBadge`, `lightweight-charts` candlestick integration, dark/neon theme tokens, and adapted mascot SVG.
- **Brand new in Wump**:
  - **Whale Habit Engine** (`src/lib/whales.ts`): unbiased `total_buy_usd_desc` wallet profiling, stablecoin/SOL/target-mint exclusion, Empirical Bayes shrinkage to observed population prior, rides-to-zero tracking, and Helius `getMultipleAccounts` program-vault filtering.
  - **Log-Space Exit-Habit Clustering**: USD-weighted agglomerative clustering separating at/below-spot from above-spot historical clusters + pool liquidity ratios.
  - **KOL Past-Call Timing Summary** (`src/lib/kol-timing.ts` + `wump_kol_timing` / `wump_kol_prior` views): shrunk historical p25/p50/p75 time-to-peak summaries and chart markers.
  - **Combined Holder-History Map, Descriptive Summary & Dynamic OG Share Card** (`src/app/t/[mint]/opengraph-image.tsx`).
  - **Reproducible 3-Layer Backtest Suite & `/accuracy` Page** (`scripts/backtest.mjs`).
  - **Free Read-Only MCP Server** (`src/app/api/mcp/route.ts`).
