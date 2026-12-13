# wump — know when callers dump

**Wump** is a free Solana token analytics tool built for the Superteam **Long Tail** hackathon (**Analytics** track, CoinGecko API × Solana).

Paste any Solana token mint — or a pump.fun, DexScreener, GMGN, or GeckoTerminal link — to answer two pre-registered, held-out tested questions:

1. **When do callers usually dump?** — Per-caller peak-timing windows (**K3**) shaded directly onto the candlestick chart for every tracked Telegram KOL who posted the token (*timing only; never peak size*).
2. **Will it hold?** — At-graduation 1 h hold odds (**C2**) for pump.fun graduates in the POD feed, displayed as **LOW / MED / HIGH** buckets using on-chain bonding-curve transfer features from Helius.

Plus a descriptive secondary view — **How these holders exited before** — showing today's top holders' cost basis vs spot price, underwater share, and past exit multiples (*history only, not a prediction: whale exit zones were tested and did not beat random*).

> **Pre-registered & honest.** Two layers passed held-out TEST and CONFIRM (**K3** `1.25×` / `1.26×` vs same-width all-KOL window; **C2** Brier skill `+16%` / `+17%`, AUC `0.70` / `0.74`). Whale exit levels failed (`0.33×–0.81×` vs random) and were demoted to descriptive history. Full protocol and every table row are published on `/accuracy` and in [docs/research/METHOD-RESULTS.md](docs/research/METHOD-RESULTS.md).

> **Data by [Coingecko API](https://www.coingecko.com/en/api)** · Free for everyone · No wallet required · Open read-only MCP endpoint

![Wump Home](docs/screenshots/home-desktop.png)

---

## Screenshots (Real Solana Tokens)

| KOL-Called Token (K3 Caller Window Band) | Fresh Pump.fun Graduate (C2 Hold Odds) |
|---|---|
| ![Wump KOL Token](docs/screenshots/token-desktop.png) | ![Wump Grad Token](docs/screenshots/token-grad-desktop.png) |

| Pre-Registered Backtest (`/accuracy`) | Dynamic Share Card (`/t/[mint]/opengraph-image`) |
|---|---|
| ![Wump Accuracy](docs/screenshots/accuracy-desktop.png) | ![Wump Share Card](docs/screenshots/share-card.png) |

| Mobile Token View (`390px`) | Docs & MCP (`/docs`) |
|---|---|
| ![Wump Mobile](docs/screenshots/token-mobile.png) | ![Wump Docs](docs/screenshots/docs-desktop.png) |

---

## How It Works

1. **Caller Timing Windows — K3 (Hero Layer, 0 API credits)**
   - Matches the token against public Telegram KOL calls in HitShit (`shills` × `outcomes`, 19,124+ resolved calls across 430+ KOLs; read-only).
   - Computes the pooled HDR50 width `w` in `log1p(minutes)` across all resolved calls (`call ts ≤ now − 24h`) and shifts the window left edge for each KOL by maximizing `λ·F_KOL(window) + (1 − λ)·F_all(window)` with `λ = n / (n + 20)`. Callers with `n < 10` resolved calls receive the all-KOL window (labeled explicitly).
   - Plots the selected caller's window as a shaded time band on the `lightweight-charts` candlestick chart (`before / inside / after window`). Per-KOL peak size tested worse than the all-KOL median (`1.10×` MAE on CONFIRM) and is never shown.
   - Precomputed in Postgres (`wump_kol_ttp` + `wump_kv['kol_pooled_ttp_hist']`) and refreshed on demand (~0.5 s, throttled to ≤1/hour) via the guarded RPC `wump_refresh_kol_ttp` — no always-on worker needed.

2. **Graduation Hold Odds — C2 ("Will it hold?", ≈69 Helius credits once per mint)**
   - Checks `pod_graduations` (read-only) for pump.fun graduation metadata (`ttg_s`, `p0`, `mayhem`, `graduated_at`, `curve`). Non-POD tokens show **`no data`**.
   - Fetches pre-graduation bonding-curve transfers (`≥ 0.1%` supply) and mint creation slot/creator via Helius `getTransactionsForAddress`, computing 10 on-chain + POD features (`large_buyers`, `top10_net_share`, `creator_share`, `sniper_share`, `bundle_share`, `large_tx_count`, etc.).
   - Scores `P(price 1h after graduation > graduation price)` with an L2 logistic regression (`λ = 10`, coefficients in `src/lib/crowd-model.json`) and displays calibrated buckets: **LOW** (`p < 0.18`), **MED** (`0.18–0.40`), **HIGH** (`p ≥ 0.40`). For tokens older than 1 hour, the card explicitly states that the 1 h outcome has already happened.
   - Because pre-graduation features never change, each mint is computed once and cached forever in `wump_crowd_features`.

3. **How These Holders Exited Before (Descriptive Secondary View)**
   - Pulls top 40 holders with cost-basis details (`top_holders?holders=40&include_pnl_details=true`, supplemented with `top_traders` on CEX-heavy mid-caps), drops program-owned vaults/PDAs via Helius `getMultipleAccounts`, and profiles each wallet's past exit multiples via CoinGecko `/onchain/wallets/{addr}/pnl` (7-day cache in `wump_wallet_habits`).
   - Displays descriptive facts only: count & supply share of top holders underwater vs their entry cost, price vs median cost basis, and each wallet's median past exit multiple on its other tokens. No whale price levels or sell-zone predictions are drawn.

4. **One-Line Verdict**
   - Deterministic, zero-AI summary strictly within supported claims (caller timing window + graduation hold bucket + underwater holder count), mirrored on the dynamic 1200×630 OG share card, X share intent, and `/api/mcp`.

---

## How CoinGecko API Is Used

All token metadata, pool liquidity, OHLCV candles, top-holder cost basis, and per-wallet historical PnL come from the **CoinGecko Analyst API** (`https://pro-api.coingecko.com/api/v3`, server-side `x-cg-pro-api-key` only, 1 credit per REST call). Every data screen displays **"Data by Coingecko API"**. Usage is logged in `wump_usage` with an 80,000-credit hard cap guard.

| CoinGecko Endpoint | Purpose in Wump | Credits / Token |
|---|---|---|
| `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` | Live price, FDV/mcap, liquidity, 24h volume, launchpad details, highest-liquidity pool | 1 |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders?holders=40&include_pnl_details=true` | Top 40 holders with balance, % supply, and average buy price (Beta) | 1 |
| `GET /onchain/networks/solana/tokens/{mint}/top_traders?traders=50&sort=unrealized_pnl_usd_desc` | Fallback active holding wallets on CEX/LP-heavy mid-caps | 0–1 |
| `GET /onchain/wallets/{addr}/pnl?networks=solana&sort=total_buy_usd_desc&per_page=100` | Unbiased per-wallet past exit multiples (cached 7 days in Supabase) | 0–22 (~0–5 warm) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Price candlesticks & volume (`15m`, `1h`, or `4h`) for the token chart | 1 |
| `GET /onchain/networks/solana/pools/{pool}` | Resolves pasted DexScreener / GeckoTerminal pool URLs to base token mint | 0–1 |
| `GET /key` | Monthly credit verification and budget tracking | 0 |

K3 caller windows and C2 graduation odds consume **0 CoinGecko credits**.

---

## How Solana Is Used

- **Helius `getTransactionsForAddress`** (Solana RPC, Developer plan):
  - **Live C2 features**: fetches the mint's earliest transaction (creator + creation slot) and paginated pre-graduation bonding-curve transfers (`direction: "out"` and `"in"`, `amount ≥ 1e12`, `blockTime < graduated_at`) to compute bundle, sniper, creator, and top-10 concentration features (~69 credits once per graduate, cached forever in `wump_crowd_features`).
  - **Pre-registered research**: reconstructed exact on-chain top-20 holder balances at snapshot `T0` across 5,500 random pump.fun → PumpSwap graduations (eliminating survivor bias; 19/20 top-holder overlap vs full history) and parsed each holder's last 1,000 pre-`T0` transactions into exit episodes.
- **Helius DAS (`getAsset`)**: authoritative on-chain SPL token metadata, supply, and logo URIs (proxied via `/api/img` with IPFS fallbacks).
- **Helius `getMultipleAccounts`**: batch-verifies top-holder accounts on mainnet to filter out program vaults, PDAs, and AMM escrows.
- **Pump.fun Graduations**: reads on-chain verified pump.fun → PumpSwap migrations from `pod_graduations`.

---

## Accuracy (`/accuracy`) — Pre-Registered Results

All numbers come from static JSON ([src/data/method-results.json](src/data/method-results.json)) generated from the pre-registered research outputs. Protocol: [PREREG.md](docs/research/PREREG.md) (`24bc36e`, committed before any outcome metric), [FREEZE.md](docs/research/FREEZE.md) (`1e83f69`, parameters tuned on DEV only before any TEST/CONFIRM fetch), [METHOD-RESULTS.md](docs/research/METHOD-RESULTS.md).

| Layer | Outcome | Held-Out TEST | Held-Out CONFIRM | Claim / Positioning |
|---|---|---|---|---|
| **KOL Peak-Time Window (K3)** | **WIN** | 4,544 calls / 207 KOLs · **56.8%** vs 45.4% same-width all-KOL window → **1.25×** `[1.15, 1.37]`, Holm `p = 0.0003` | 1,376 calls / 130 KOLs · **54.6%** vs 43.4% → **1.26×** `[1.11, 1.44]`, `p = 0.0006` | Ported. Timing windows only (peak size worse than pooled: MAE ratio `1.10`). |
| **Crowd Hold Odds (C2)** | **WIN** | 692 pump.fun grads · Brier **0.1776** vs 0.2112 base → **+15.9% BSS** `[9.6%, 22.0%]`, **AUC 0.704**, Holm `p = 0.0002` | 463 grads · Brier **0.1478** vs 0.1786 → **+17.2% BSS** `[8.8%, 25.1%]`, **AUC 0.739**, `p = 0.0002` | Ported. Shown as LOW / MED / HIGH buckets (calibration caveat; 8 days of one launchpad). |
| **Whale Exit Levels (10 price variants)** | **NO WIN** | 149 tokens · all 10 variants **below** random zones of equal width (**0.33×–0.81×**, all `p = 1.00`) | — | Not claimed. Shown as descriptive holder cost-basis & exit history only. |
| **Whale Time Windows (V7)** | **Fails qualifier** | 149 tokens · **4.09×** vs uniform random (`p_Holm = 0.0011`), but **0.82×** `[0.74, 0.91]` vs naive "right after snapshot" control | 107 tokens · **3.98×** vs random, **0.86×** `[0.78, 0.94]` vs naive control | Not a habit edge; not ported. |

Parity checks verified against the research codebase:
- **K3 TS port** reproduces `4,544` TEST calls with exact hit rate **`0.568442`** (`scripts/verify-parity.mjs`).
- **C2 Helius feature pipeline** matches research features on 5 graduates with **`max abs diff = 0`** (`scripts/verify-crowd-features.mjs`).

---

## Limits & Caveats

- **KOL windows are wide**: median K3 window on TEST runs ~25 min to ~9 h after posting; the proven edge is *placement*, not minute-level precision. Covers public Telegram KOL channels (HitShit dataset); X-only callers are not included.
- **Crowd training window**: C2 was trained on ~8 days of pump.fun graduations (`Dec 5–13, 2026`, 2,308 graduations, 1 h label) from one launchpad; second-highest decile was over-confident on CONFIRM, which is why Wump shows LOW / MED / HIGH buckets rather than exact percentages.
- **Whale scope**: whale price zones failed on fresh pump.fun graduates (71% of top holders were underwater at snapshot `T0` and sold around market price rather than habit levels); mid-caps were not tested. Wallet PnL cannot observe sells made after transferring to another wallet or CEX.
- **Not financial advice**: all outputs describe tested historical patterns with known error rates.

---

## Free & MCP (`/api/mcp`)

Wump is 100% free — no login, no wallet connection, no paid tiers, no BYOK. Per-IP SHA-256 rate limiting + 20-minute map caching + 7-day wallet caching + permanent C2 feature caching protect API credits.

Any AI agent can query Wump via its read-only Streamable HTTP MCP endpoint (`POST /api/mcp`, tool `token_report(mint)` — legacy alias `sell_map` also supported):

```bash
curl -s -X POST https://<your-wump-host>/api/mcp \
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

1. Copy `.env.example` to `.env.local` and populate server-side keys (never commit `.env*`):
   ```bash
   cp .env.example .env.local
   ```
2. Apply Supabase migrations in order:
   - `supabase/migrations/0001_wump_schema.sql`
   - `supabase/migrations/0002_k3_c2_port.sql`
   Insert `sha256(WUMP_INGEST_SECRET)` into `private.wump_config (k='ingest_hash')`.
3. Install, test, typecheck, lint, and run:
   ```bash
   npm install
   npm test
   npm run typecheck
   npm run lint
   npm run build
   npm run start
   ```
4. **No always-on worker required**: K3 pooled/per-KOL TTP histograms refresh automatically inside Postgres via `wump_refresh_kol_ttp` (on-demand, throttled to ≤1/hour, ~0.5 s), and C2 features compute on-demand once per graduated mint and cache forever in `wump_crowd_features`. Optional periodic warming (`npm run warm`) can run on Render Cron Jobs, Koyeb, or Northflank Sandbox.

---

## Built on HitShit and POD

Wump builds on our two earlier prototypes from this hackathon window (**HitShit**, first commit `2026-12-12`; **POD — Pumped or Dumped**, first commit `2026-12-13`):

- **Reused (read-only data & copied UI/infra patterns)**:
  - Read-only Supabase tables from HitShit (`kols`, `shills`, `outcomes` — public Telegram KOL calls) and POD (`pod_graduations`).
  - Copied & adapted infra from POD: CoinGecko budget guard (`budget.ts`), Helius RPC wrapper (`helius.ts`), same-origin `/api/img` IPFS-fallback proxy, `CgBadge`, `lightweight-charts` integration, dark/neon theme tokens, and mascot SVG.
- **Brand new in Wump**:
  - **Pre-registered 3-layer empirical research** ([docs/research/](docs/research/)): on-chain T0 holder reconstruction across 5,500 pump.fun graduations, Holm-corrected DEV/TEST/CONFIRM evaluation, and honest reporting of both wins and failures.
  - **K3 Shrunk Per-KOL Peak-Timing Engine** (`src/lib/kol-window.ts`, `src/lib/kol-timing.ts`, `wump_kol_ttp`, `wump_refresh_kol_ttp`).
  - **C2 At-Graduation Hold-Odds Model + Helius `getTransactionsForAddress` Feature Pipeline** (`src/lib/crowd-model.ts`, `src/lib/crowd-live.ts`, `wump_crowd_features`).
  - **Descriptive Holder Cost-Basis & Past-Exit Explorer** (`src/lib/whales.ts`), unified token chart with K3 time-band overlay (`src/components/TokenChart.tsx`), dynamic OG share card, `/accuracy` dashboard, and free read-only MCP endpoint (`/api/mcp`).
