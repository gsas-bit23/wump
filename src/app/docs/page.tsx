import Link from "next/link";
import CgBadge from "@/components/CgBadge";

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-lime">
              Documentation
            </div>
            <h1 className="display mt-1 text-3xl text-fg sm:text-4xl">
              How Wump Works
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-mute">
              Full methodology, mathematical formulas, CoinGecko &amp; Solana endpoints, data sources, privacy guarantees, and free MCP integration. All outputs describe historical patterns — not predictions or financial advice.
            </p>
          </div>
          <CgBadge />
        </div>
      </section>

      {/* 1. Method & Formulas */}
      <section className="card space-y-5 p-5 sm:p-7">
        <h2 className="text-lg font-extrabold text-fg">1. Three-Layer Historical Pattern Formulas</h2>

        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-gold">
            Layer A (Hero) — Past Exit Habits of Today&apos;s Top Holders
          </h3>
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-mute">
            <li>
              Fetch the top 40 holders via CoinGecko{" "}
              <code className="num text-xs text-fg">/onchain/networks/solana/tokens/&#123;mint&#125;/top_holders?holders=40&amp;include_pnl_details=true</code>.
              Drop rows with null <code className="num text-xs text-fg">average_buy_price_usd</code> (CEX hot wallets, LPs, treasuries). On CEX-heavy mid-caps with fewer than 6 PnL-tracked holders, supplement with active holding traders from{" "}
              <code className="num text-xs text-fg">/top_traders?sort=unrealized_pnl_usd_desc</code>.
            </li>
            <li>
              Call Helius Solana RPC <code className="num text-xs text-fg">getMultipleAccounts</code> in one batch to filter out any remaining non-EOA program vaults, AMM pools, or PDA escrows (keeping System Program wallets).
            </li>
            <li>
              For each trader wallet (up to 22 largest by USD value), query{" "}
              <code className="num text-xs text-fg">/onchain/wallets/&#123;addr&#125;/pnl?networks=solana&amp;sort=total_buy_usd_desc&amp;per_page=100</code>. Sorting by{" "}
              <code className="num text-xs text-fg">total_buy_usd_desc</code> avoids winner-selection bias (unlike default PnL sorting) so we observe wins, losses, and bags ridden to zero.
            </li>
            <li>
              Exclude stablecoins/SOL/LSTs and the target mint itself (preventing self-leakage). For every closed position (<code className="num text-xs text-fg">total_sell_count &gt; 0</code>), compute{" "}
              <code className="num text-xs text-fg">mult = average_sell_price_usd / average_buy_price_usd</code>. A wallet&apos;s personal take-profit habit is the median of its profitable exits (<code className="num text-xs text-fg">mult ≥ 1.05</code>), cached 7 days in Supabase. When a wallet has fewer than 3 profitable exits (<code className="num text-xs text-fg">n &lt; 3</code>), we apply Empirical Bayes shrinkage toward the observed population prior across all cached wallets:{" "}
              <code className="num text-xs text-fg">effective = (n/3) · raw_med + (1 - n/3) · prior</code>.
            </li>
            <li>
              <strong>Historical habit level</strong> = <code className="num text-xs text-fg">avg_buy_price_usd × effective_mult</code> (where these wallets took profit on past tokens, applied to their current entry cost). Levels already at or below current spot price are flagged <strong className="text-pink">at/below spot</strong>. Remaining levels are merged via USD-weighted log-space agglomerative clustering into 3–5 historical clusters (minimum 18% spacing, keeping at/below-spot and above-spot clusters separate) and compared against pool liquidity. Historical reference only — not a price target or forecast.
            </li>
          </ol>
        </div>

        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-cyan">
            Layer B — KOL Past-Call Pattern
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-mute">
            Reads tracked calls from the shared read-only HitShit dataset (493 KOLs, 87,000+ calls, 19,078 scored 24h outcomes collected from <strong>public Telegram channel posts</strong> via <code className="num text-xs text-fg">t.me/s</code> previews). For each KOL who called the mint, Wump computes their historical 25th / 50th / 75th percentile <code className="num text-xs text-fg">time_to_peak_min</code>, median peak return, and median 24h return, shrinking smoothly toward the global population prior (median 45 min, +36.8% peak, -45.1% 24h) whenever <code className="num text-xs text-fg">n &lt; 10</code>.
          </p>
        </div>

        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-lime">
            Layer C — Pump.fun Graduation History (Fresh &lt;48h only)
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-mute">
            Built read-only over POD&apos;s on-chain verified <code className="num text-xs text-fg">pod_graduations</code> study (2,275+ pump.fun graduates). Only shown when the token is a pump.fun graduate under 48 hours old. Matches age bucket (<code className="num text-xs text-fg">0-1h</code>, <code className="num text-xs text-fg">1-6h</code>, <code className="num text-xs text-fg">6-48h</code>) × graduation market-cap bucket (<code className="num text-xs text-fg">&lt;30k</code>, <code className="num text-xs text-fg">30k-60k</code>, <code className="num text-xs text-fg">60k-150k</code>, <code className="num text-xs text-fg">&gt;150k</code>) to report the historical share of similar launches that stayed above graduation price.
          </p>
        </div>
      </section>

      {/* 2. CoinGecko API Endpoint & Credit Table */}
      <section className="card p-5 sm:p-7">
        <h2 className="text-lg font-extrabold text-fg">2. CoinGecko API Usage &amp; Credit Budget</h2>
        <p className="mt-1.5 text-sm text-mute">
          Wump runs on a server-side CoinGecko Analyst API key (1 credit per REST call, 500 req/min). Project usage is tracked in <code className="num text-xs text-fg">wump_usage</code> with a hard 80,000-credit budget guard.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line text-[11px] uppercase tracking-wider text-mute">
                <th className="py-2 pr-3">Endpoint</th>
                <th className="py-2 pr-3">Purpose</th>
                <th className="py-2">Credits / Map</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/50 text-mute">
              <tr>
                <td className="num py-2 pr-3 text-fg">/onchain/networks/solana/tokens/&#123;mint&#125;?include=top_pools</td>
                <td className="py-2 pr-3">Price, FDV, liquidity, volume, launchpad details &amp; top pool</td>
                <td className="num py-2">1</td>
              </tr>
              <tr>
                <td className="num py-2 pr-3 text-fg">/onchain/networks/solana/tokens/&#123;mint&#125;/top_holders</td>
                <td className="py-2 pr-3">Top 40 holders with balance, % supply &amp; avg buy price (Beta)</td>
                <td className="num py-2">1</td>
              </tr>
              <tr>
                <td className="num py-2 pr-3 text-fg">/onchain/networks/solana/tokens/&#123;mint&#125;/top_traders</td>
                <td className="py-2 pr-3">Fallback active holding whales on CEX-heavy mid-caps</td>
                <td className="num py-2">0–1</td>
              </tr>
              <tr>
                <td className="num py-2 pr-3 text-fg">/onchain/wallets/&#123;addr&#125;/pnl?networks=solana</td>
                <td className="py-2 pr-3">Per-wallet past exit multiples &amp; rides-to-zero rate (cached 7d)</td>
                <td className="num py-2">0–22 (avg ~5 warm)</td>
              </tr>
              <tr>
                <td className="num py-2 pr-3 text-fg">/onchain/networks/solana/pools/&#123;pool&#125;/ohlcv/&#123;tf&#125;</td>
                <td className="py-2 pr-3">Price candlesticks &amp; volume for the sell-map chart</td>
                <td className="num py-2">1</td>
              </tr>
              <tr>
                <td className="num py-2 pr-3 text-fg">/onchain/networks/solana/pools/&#123;pool&#125;/trades/range</td>
                <td className="py-2 pr-3">Backtest only: real sell-volume clustering around historical habit clusters</td>
                <td className="num py-2">Backtest job</td>
              </tr>
              <tr>
                <td className="num py-2 pr-3 text-fg">/key</td>
                <td className="py-2 pr-3">Monthly credit verification &amp; budget monitoring</td>
                <td className="num py-2">0</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Free MCP Endpoint */}
      <section className="card space-y-3 p-5 sm:p-7">
        <h2 className="text-lg font-extrabold text-fg">3. Free MCP Endpoint (<code className="num text-lime">/api/mcp</code>)</h2>
        <p className="text-sm text-mute">
          Wump exposes a free, read-only Streamable HTTP Model Context Protocol (MCP) server at{" "}
          <code className="num text-xs text-fg">POST /api/mcp</code> with one tool:{" "}
          <code className="num text-xs text-fg">sell_map(mint)</code>. No API key or wallet required (rate-limited to 15 uncached maps/hr and 60 cached reads/hr per IP).
        </p>
        <pre className="num overflow-x-auto rounded-xl border border-line bg-bg/80 p-3.5 text-xs text-fg/90">
{`curl -s -X POST https://<your-wump-host>/api/mcp \\
  -H 'content-type: application/json' \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "sell_map",
      "arguments": { "mint": "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump" }
    }
  }'`}
        </pre>
      </section>

      {/* 4. Limits, Privacy & FAQ */}
      <section className="card space-y-4 p-5 sm:p-7">
        <h2 className="text-lg font-extrabold text-fg">4. Limits, Privacy &amp; FAQ</h2>
        <div className="space-y-3 text-sm leading-relaxed text-mute">
          <p>
            <strong className="text-fg">Why can&apos;t some huge tokens show 40 whale walls?</strong>{" "}
            CoinGecko&apos;s <code className="num text-xs text-fg">top_holders</code> (Beta) returns null average buy prices for CEX hot wallets, LP vaults, and accounts funded via transfers instead of DEX swaps. Wump explicitly filters those out and reports how many holders were mapped.
          </p>
          <p>
            <strong className="text-fg">Does average_sell / average_buy capture laddered partial exits?</strong>{" "}
            Only as a volume-weighted average multiple. A whale who sells half at 2x and half at 6x looks like ~4x. Transfers to fresh wallets before selling are also invisible to single-wallet PnL.
          </p>
          <p>
            <strong className="text-fg">Privacy &amp; Rate Limits:</strong>{" "}
            Wump is 100% free with no logins, no cookies, and no wallet connection required. Client IPs are one-way SHA-256 hashed in memory for rate limiting (20 fresh maps/hr per IP) and never stored in plaintext.
          </p>
          <p>
            <strong className="text-fg">Built on HitShit &amp; POD:</strong>{" "}
            Wump reuses read-only datasets and UI/infra patterns from our earlier hackathon builds during Dec 12–13 2026 (HitShit&apos;s public-Telegram KOL outcome table and POD&apos;s pump.fun graduation study, image proxy, and chart/badge helpers), while introducing the wallet exit-habit engine, log-space cluster grouping, KOL past-call timing summary, combined holder-history map, backtest suite, share cards, and MCP server.
          </p>
        </div>
        <div className="pt-2">
          <Link href="/accuracy" className="text-sm font-bold text-lime hover:underline">
            Read the real backtest results on /accuracy →
          </Link>
        </div>
      </section>
    </div>
  );
}
