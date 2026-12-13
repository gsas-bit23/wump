import type { Metadata } from "next";
import Link from "next/link";
import CgBadge from "@/components/CgBadge";
import R from "@/data/method-results.json";

export const metadata: Metadata = {
  title: "Docs — methods, data & MCP · wump",
  description: "How Wump computes caller timing windows (K3), pump.fun hold odds (C2) and descriptive holder facts; data sources, credits and MCP usage.",
};

function C({ children }: { children: React.ReactNode }) {
  return <code className="num rounded bg-panel2 px-1 py-0.5 text-[12px] text-fg">{children}</code>;
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-20 p-5 sm:p-6">
      <h2 className="display text-2xl text-fg">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-mute">{children}</div>
    </section>
  );
}

const MCP_EXAMPLE = `POST /api/mcp
{"jsonrpc":"2.0","id":1,"method":"tools/call",
 "params":{"name":"token_report","arguments":{"mint":"<mint or pump.fun URL>"}}}`;

export default function DocsPage() {
  const k3 = R.kol.test.find((r) => r.id === "K3")!;
  const c2 = R.crowd.test.find((r) => r.id === "C2")!;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-lime">Docs</div>
            <h1 className="display mt-1 text-3xl text-fg sm:text-4xl">How Wump works</h1>
          </div>
          <CgBadge />
        </div>
        <p className="mt-3 text-sm text-mute">
          Wump answers two questions about a Solana token: <strong className="text-fg">when do the callers who posted it usually dump?</strong> and{" "}
          <strong className="text-fg">will a fresh pump.fun graduate hold?</strong> Both methods passed a pre-registered test on held-out data (
          <Link href="/accuracy" className="underline decoration-line underline-offset-2 hover:text-lime">
            /accuracy
          </Link>
          ). It also shows descriptive facts about today&apos;s top holders.
        </p>
        <nav className="mt-4 flex flex-wrap gap-2 text-xs">
          {[
            ["#k3", "Caller windows (K3)"],
            ["#c2", "Hold odds (C2)"],
            ["#holders", "Holder facts"],
            ["#tested", "What failed"],
            ["#data", "Data sources"],
            ["#credits", "Credits"],
            ["#mcp", "MCP"],
            ["#faq", "FAQ"],
          ].map(([h, t]) => (
            <a key={h} href={h} className="rounded-full border border-line bg-panel2 px-3 py-1 font-semibold text-fg hover:border-lime/50">
              {t}
            </a>
          ))}
        </nav>
      </section>

      <Section id="k3" title="Caller timing windows (K3)">
        <p>
          For every tracked KOL who posted the token, Wump shows the window after posting in which that KOL&apos;s past calls usually reached their 24 h
          price peak, e.g. <em>&ldquo;this caller&apos;s past calls usually peaked 25m–9h after posting&rdquo;</em>. Timing only: per-KOL peak size tested
          worse than the all-KOL median, so Wump never shows a peak size or target price.
        </p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Target: <C>y = log1p(minutes from call to the 24 h peak)</C> on [0, 1440]. Only calls whose 24 h outcome is resolved (<C>call ts ≤ now − 24h</C>
            ) count as history.
          </li>
          <li>
            Width <C>w</C> = the pooled HDR50: the shortest log-interval holding half of all resolved calls from all KOLs. Every window has this width.
          </li>
          <li>
            Placement: choose the left edge that maximises <C>λ·F_KOL(window) + (1−λ)·F_all(window)</C> with <C>λ = n/(n+20)</C>, where <C>n</C> is the
            KOL&apos;s resolved calls. KOLs with fewer than 10 resolved calls get the all-KOL window (labelled as such).
          </li>
          <li>On the chart the window is a shaded band starting at the call time. Status: before / inside / after the window.</li>
        </ol>
        <p>
          Tested on {k3.nCalls.toLocaleString("en-US")} held-out calls by {k3.nKols} KOLs: {(k3.hit * 100).toFixed(0)}% vs {(k3.hitPooled * 100).toFixed(0)}%
          for a same-width all-KOL window ({k3.lift.toFixed(2)}×), confirmed on {R.kol.confirm.nCalls.toLocaleString("en-US")} later calls.
        </p>
        <p>
          Storage: <C>wump_kol_ttp</C> (per-KOL sorted time-to-peak lists) and <C>wump_kv[&apos;kol_pooled_ttp_hist&apos;]</C> (1,441 minute counts). Both are
          rebuilt inside Postgres by the guarded RPC <C>wump_refresh_kol_ttp</C> from HitShit&apos;s <C>outcomes</C> × <C>shills</C> (read-only). The web app
          triggers it on demand when the data is older than 1 hour (throttled, ~0.5 s), so no background worker is needed.
        </p>
      </Section>

      <Section id="c2" title="Will it hold? (C2)">
        <p>
          For pump.fun graduates in the POD feed: the odds that the price 1 hour after graduation was above the graduation price, judged with information
          known <em>at</em> graduation. Shown as <strong className="text-fg">LOW</strong> (p &lt; {R.crowd.displayBuckets.lowBelow}),{" "}
          <strong className="text-fg">MED</strong> or <strong className="text-fg">HIGH</strong> (p ≥ {R.crowd.displayBuckets.highFrom}), never as a precise
          percentage. For tokens older than 1 hour the outcome has already happened; the badge then reads as &ldquo;at graduation the model said…&rdquo;.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            POD features (<C>pod_graduations</C>, read-only): time to graduate, market cap at graduation, mayhem flag, hour of day.
          </li>
          <li>
            On-chain features from Helius <C>getTransactionsForAddress</C>: bonding-curve transfers ≥ 0.1% of supply before graduation, giving large net
            buyers, top-10 net share, creator share, sniper share (≤ 3 slots after creation), bundle share (creation slot) and large-transfer count. Creator =
            fee payer of the mint&apos;s first transaction.
          </li>
          <li>
            Model: L2 logistic regression (λ = 10), refit on all {R.crowd.splits.dev + R.crowd.splits.test + R.crowd.splits.confirm} graduations; coefficients
            in <C>src/lib/crowd-model.json</C>.
          </li>
          <li>
            Features never change after graduation, so each mint is computed once and cached forever in <C>wump_crowd_features</C>.
          </li>
        </ul>
        <p>
          Tested on {c2.n} held-out graduations: Brier score {(c2.bss * 100).toFixed(0)}% better than the base rate (AUC {c2.auc.toFixed(2)}); confirmed on{" "}
          {R.crowd.confirm.n} later graduations. Caveat: ~8 days of data from one launchpad. Not in the POD feed → &ldquo;no data&rdquo;.
        </p>
      </Section>

      <Section id="holders" title="How these holders exited before (descriptive)">
        <p>
          From CoinGecko <C>top_holders</C> (with PnL details) and each wallet&apos;s <C>/onchain/wallets/&#123;addr&#125;/pnl</C>: how many profiled top
          holders are underwater versus their own cost basis, the median cost basis versus price, and each wallet&apos;s median sell/buy multiple on its other
          tokens. CEX/LP rows without a cost basis and program-owned accounts (Helius <C>getMultipleAccounts</C>) are filtered out.
        </p>
        <p>
          These are facts about the past. Wump does not turn them into price levels: that was tested and failed (below).
        </p>
      </Section>

      <Section id="tested" title="What was tested and failed">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-fg">Whale exit levels</strong> (&ldquo;holders usually sell at their entry × habit multiple&rdquo;): 10 variants, all below
            random zones of equal width on {R.whale.test[0].n} held-out pump.fun tokens (best {Math.max(...R.whale.test.filter((r) => r.id !== "V7").map((r) => r.lift)).toFixed(2)}×).
          </li>
          <li>
            <strong className="text-fg">Whale time windows (V7)</strong>: beat random windows but lost to a naive &ldquo;right after the snapshot&rdquo; window.
            Not used.
          </li>
          <li>
            <strong className="text-fg">Per-KOL peak size</strong>: worse than the all-KOL median. Not shown.
          </li>
          <li>
            <strong className="text-fg">First-round methods</strong> (per-KOL IQR windows, age × mcap cohort odds): no edge; replaced by K3 and C2.
          </li>
        </ul>
      </Section>

      <Section id="data" title="Data sources">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-fg">CoinGecko API</strong> (on-chain endpoints): token, pools, OHLCV, top holders, wallet PnL. See table below.
          </li>
          <li>
            <strong className="text-fg">HitShit</strong> KOL dataset: public posts from Telegram KOL channels with 24 h outcomes per call (time to peak). Read
            only.
          </li>
          <li>
            <strong className="text-fg">POD</strong> pump.fun graduation feed (<C>pod_graduations</C>): graduation time, price, time to graduate, curve. Read
            only.
          </li>
          <li>
            <strong className="text-fg">Helius</strong> (Solana RPC): <C>getTransactionsForAddress</C> for C2 features, DAS <C>getAsset</C> for metadata and
            logos, <C>getMultipleAccounts</C> to drop program-owned holders.
          </li>
        </ul>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[11px] uppercase tracking-wider text-mute">
              <tr>
                <th className="py-2 pr-3">CoinGecko endpoint</th>
                <th className="py-2 pr-3">Used for</th>
                <th className="py-2 pr-3">Credits</th>
              </tr>
            </thead>
            <tbody className="text-fg/90">
              {[
                ["/onchain/networks/solana/tokens/{mint}?include=top_pools", "price, mcap, liquidity, best pool", "1"],
                ["/onchain/networks/solana/tokens/{mint}/top_holders", "top 40 holders + cost basis", "1"],
                ["/onchain/networks/solana/tokens/{mint}/top_traders", "fallback when holders are mostly CEX/LP", "0–1"],
                ["/onchain/wallets/{addr}/pnl", "each holder's past exit multiples (cached 7 d)", "0–22"],
                ["/onchain/networks/solana/pools/{pool}/ohlcv/{tf}", "price candles for the chart", "1"],
              ].map(([e, u, c]) => (
                <tr key={e} className="border-t border-line/60">
                  <td className="num py-1.5 pr-3">{e}</td>
                  <td className="py-1.5 pr-3 text-mute">{u}</td>
                  <td className="num py-1.5 pr-3">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="credits" title="Credits per token">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[11px] uppercase tracking-wider text-mute">
              <tr>
                <th className="py-2 pr-3">Part</th>
                <th className="py-2 pr-3">CoinGecko</th>
                <th className="py-2 pr-3">Helius</th>
                <th className="py-2 pr-3">Supabase</th>
              </tr>
            </thead>
            <tbody className="text-fg/90">
              <tr className="border-t border-line/60">
                <td className="py-1.5 pr-3">Caller windows (K3)</td>
                <td className="num py-1.5 pr-3">0</td>
                <td className="num py-1.5 pr-3">0</td>
                <td className="py-1.5 pr-3 text-mute">2 small reads</td>
              </tr>
              <tr className="border-t border-line/60">
                <td className="py-1.5 pr-3">Hold odds (C2)</td>
                <td className="num py-1.5 pr-3">0</td>
                <td className="num py-1.5 pr-3">≈ 69 once per graduate</td>
                <td className="py-1.5 pr-3 text-mute">cached forever</td>
              </tr>
              <tr className="border-t border-line/60">
                <td className="py-1.5 pr-3">Token, chart &amp; holders</td>
                <td className="num py-1.5 pr-3">3–26</td>
                <td className="num py-1.5 pr-3">2</td>
                <td className="py-1.5 pr-3 text-mute">page cached 20 min</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>A global budget guard refuses uncached CoinGecko calls above the project cap; per-IP rate limits protect the free service.</p>
      </Section>

      <Section id="mcp" title="Free MCP endpoint">
        <p>
          <C>/api/mcp</C> speaks MCP over Streamable HTTP (JSON-RPC 2.0, read-only). One tool, <C>token_report(mint)</C>, returns the caller windows, hold
          odds bucket and holder facts as JSON. No key or wallet; 15 uncached reports and 60 total calls per hour per IP.
        </p>
        <pre className="num overflow-x-auto rounded-xl border border-line bg-bg/70 p-3 text-[12px] text-fg">{MCP_EXAMPLE}</pre>
      </Section>

      <Section id="faq" title="FAQ">
        <p>
          <strong className="text-fg">Is this financial advice?</strong> No. These are tested patterns from the past with known error rates.
        </p>
        <p>
          <strong className="text-fg">Why are windows so wide?</strong> Peak times vary a lot. The test showed that placing the window per caller beats a
          generic window of the same width; it did not show precise timing.
        </p>
        <p>
          <strong className="text-fg">Why &ldquo;no data&rdquo; for hold odds?</strong> The model only covers pump.fun graduates captured by the POD feed.
        </p>
        <p>
          <strong className="text-fg">Privacy?</strong> No logins, cookies or wallets. IPs are hashed (SHA-256) for rate limiting only.
        </p>
        <p>
          <strong className="text-fg">Built on?</strong> HitShit (KOL outcomes) and POD (pump.fun graduations), both built during this hackathon. New in
          Wump: the pre-registered research, K3 windows, C2 odds with Helius features, the token page, share card and MCP.
        </p>
      </Section>
    </div>
  );
}
