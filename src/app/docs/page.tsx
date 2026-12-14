import type { Metadata } from "next";
import { canonical } from "@/lib/site";
import Link from "next/link";
import CgBadge from "@/components/CgBadge";
import KineticTitle from "@/components/motion/KineticTitle";
import { Reveal, RevealItem } from "@/components/motion/Reveal";
import DocsToc from "@/components/docs/DocsToc";
import R from "@/data/method-results.json";

export const metadata: Metadata = {
  title: "Docs — methods, CoinGecko API & MCP · wump",
  description:
    "How Wump computes caller dump-timing windows (K3) and pump.fun graduation hold odds (C2), how CoinGecko API and Solana are used, and free MCP usage.",
  alternates: { canonical: canonical("/docs") },
  openGraph: { title: "Docs — methods, CoinGecko API & MCP · wump", description: "How Wump computes caller dump-timing windows (K3) and pump.fun graduation hold odds (C2), how CoinGecko API and Solana are used, and free MCP usage.", type: "website", siteName: "wump", url: canonical("/docs") },
  twitter: { card: "summary_large_image", title: "Docs — methods, CoinGecko API & MCP · wump", description: "How Wump computes caller dump-timing windows (K3) and pump.fun graduation hold odds (C2), how CoinGecko API and Solana are used, and free MCP usage." },
};

function C({ children }: { children: React.ReactNode }) {
  return <code className="num border border-rule bg-ink px-1 py-0.5 text-[12px] text-bone">{children}</code>;
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <Reveal as="section" amount={0.05} className="scroll-mt-24 border-t border-rule pt-8">
      <RevealItem id={id} className="scroll-mt-24">
        <h2 className="display text-4xl sm:text-5xl">{title}</h2>
      </RevealItem>
      <RevealItem className="mt-4 space-y-3 text-[15px] leading-relaxed text-dust">{children}</RevealItem>
    </Reveal>
  );
}

const TOC: [string, string][] = [
  ["#how-to-use", "How to use"],
  ["#k3", "Caller windows (K3)"],
  ["#c2", "Hold odds (C2)"],
  ["#forward", "Live forward test"],
  ["#hc", "High-confidence ★"],
  ["#data", "CoinGecko & data"],
  ["#credits", "Credits"],
  ["#mcp", "Free MCP"],
  ["#faq", "FAQ"],
];

const MCP_EXAMPLE = `POST /api/mcp
{"jsonrpc":"2.0","id":1,"method":"tools/call",
 "params":{"name":"token_report","arguments":{"mint":"<mint or pump.fun URL>"}}}`;

export default function DocsPage() {
  const k3 = R.kol.test;
  const c2 = R.crowd.test;
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <section className="pb-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="label fade-up text-molten">Docs</div>
            <KineticTitle className="display mt-3 text-[clamp(3.2rem,10vw,7.5rem)]" lines={[{ text: "How wump" }, { text: "works.", className: "text-tide" }]} />
          </div>
          <CgBadge />
        </div>
        <p className="fade-up mt-4 max-w-2xl text-sm text-dust sm:text-base" style={{ ["--d" as string]: "350ms" }}>
          Paste a Solana token to answer two pre-registered, held-out tested questions: <strong className="text-bone">when do callers usually dump?</strong>{" "}
          and <strong className="text-bone">will a fresh pump.fun graduate hold?</strong> See full test numbers on{" "}
          <Link href="/accuracy" className="link-u text-bone hover:text-volt">
            /accuracy
          </Link>
          .
        </p>
      </section>
      <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
        <aside className="relative">
          <DocsToc items={TOC} />
        </aside>
        <div className="min-w-0 space-y-12">
      <Section id="how-to-use" title="How to use">
        <p>New here? Three steps:</p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            <strong className="text-bone">Paste a token.</strong> Enter a Solana mint address, or a pump.fun, DexScreener, GMGN or GeckoTerminal link.
          </li>
          <li>
            <strong className="text-bone">Read the dials.</strong> The <strong className="text-bone">Dump Dial</strong> shows each tracked caller&apos;s usual
            peak window and how long ago they posted. The <strong className="text-bone">hold-odds gauge</strong> shows LOW / MED / HIGH for a fresh pump.fun
            graduation.
          </li>
          <li>
            <strong className="text-bone">Look for the ★.</strong> A ★ marks a high-confidence call.
          </li>
        </ol>
        <p>
          <strong className="text-bone">Who it helps / when to use it</strong>
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-bone">Before buying a shilled coin:</strong> see when that caller&apos;s pumps usually peak and how long since they posted,
            so you know if you&apos;re late.
          </li>
          <li>
            <strong className="text-bone">Already in?</strong> See whether you&apos;re before, inside or after the caller&apos;s usual peak window to plan your
            exit.
          </li>
          <li>
            <strong className="text-bone">Compare callers:</strong> see whose pumps last and who dumps fast, from real history.
          </li>
          <li>
            <strong className="text-bone">Fresh pump.fun graduation:</strong> LOW / MED / HIGH hold odds; LOW is a warning sign (snipers, bundles, concentrated
            holders).
          </li>
          <li>
            <strong className="text-bone">★ = high-confidence calls,</strong> where it has been more accurate.
          </li>
          <li>
            <Link href="/track" className="link-u text-bone hover:text-volt">
              /track
            </Link>{" "}
            <strong className="text-bone">= a live, public record</strong> of how it&apos;s actually doing.
          </li>
        </ul>
        <p className="text-bone">Free, no wallet. Improves odds, never guarantees. Not financial advice.</p>
      </Section>
      <Section id="k3" title="Caller timing windows (K3)">
        <p>
          For every tracked Telegram KOL who called the token, Wump plots the window after posting in which that caller&apos;s past calls usually hit their
          24 h price peak — e.g. <em>&ldquo;past calls usually peaked 25m–9h after posting&rdquo;</em>. Timing only; never peak size or target price.
        </p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Target: <C>log1p(minutes from call to 24 h peak)</C> on [0, 1440], scored from CoinGecko OHLCV candles in HitShit. Only resolved calls (
            <C>call ts ≤ now − 24h</C>) count as history.
          </li>
          <li>
            Width <C>w</C> = pooled HDR50 (shortest log-interval holding 50% of all resolved calls). Every window shares this width.
          </li>
          <li>
            Placement: pick the left edge maximizing <C>λ·F_KOL(window) + (1−λ)·F_all(window)</C> with <C>λ = n/(n+20)</C>. Callers with &lt; 10 resolved
            calls get the all-caller window (labeled).
          </li>
        </ol>
        <p>
          Validated on {k3.nCalls.toLocaleString("en-US")} held-out calls ({(k3.hit * 100).toFixed(0)}% vs {(k3.hitPooled * 100).toFixed(0)}%,{" "}
          {k3.lift.toFixed(2)}×) and confirmed on {R.kol.confirm.nCalls.toLocaleString("en-US")} later calls ({R.kol.confirm.lift.toFixed(2)}×). Stored in{" "}
          <C>wump_kol_ttp</C> and refreshed on-demand inside Postgres (~0.5 s, ≤1/hr).
        </p>
      </Section>

      <Section id="c2" title="Will it hold? (C2)">
        <p>
          For pump.fun graduates in the POD feed: the odds that the CoinGecko price 1 h after graduation stayed above the graduation price, judged strictly
          at graduation. Shown as <strong className="text-bone">LOW</strong> (p &lt; {R.crowd.displayBuckets.lowBelow}),{" "}
          <strong className="text-bone">MED</strong>, or <strong className="text-bone">HIGH</strong> (p ≥ {R.crowd.displayBuckets.highFrom}).
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-bone">POD graduation metadata</strong> (<C>pod_graduations</C>): time to graduate, graduation market cap (<C>p0</C> from
            CoinGecko 1m open), mayhem flag, hour of day.
          </li>
          <li>
            <strong className="text-bone">Solana on-chain features</strong> (Helius <C>getTransactionsForAddress</C>): pre-graduation bonding-curve transfers
            ≥ 0.1% supply → large buyers, top-10 share, creator share, sniper share (≤ 3 slots), bundle share (creation slot), and large-transfer count.
          </li>
          <li>
            <strong className="text-bone">Model</strong>: L2 logistic regression (λ = 10, n = {R.crowd.splits.dev + R.crowd.splits.test + R.crowd.splits.confirm}
            ) in <C>src/lib/crowd-model.json</C>. Computed once per mint and cached forever in <C>wump_crowd_features</C>.
          </li>
        </ul>
        <p>
          Validated on {c2.n} held-out graduates (BSS +{(c2.bss * 100).toFixed(1)}%, AUC {c2.auc.toFixed(2)}) and confirmed on {R.crowd.confirm.n} later
          graduates (BSS +{(R.crowd.confirm.bss * 100).toFixed(1)}%, AUC {R.crowd.confirm.auc.toFixed(2)}). Not in the POD feed → &ldquo;no data&rdquo;.
        </p>
      </Section>

      <Section id="forward" title="Live forward test (/track)">
        <p>
          Since <strong className="text-bone">Dec 13, 2026 08:20 UTC (13:20 PKT)</strong> a worker logs a prediction for every new event the moment it shows up,
          before its outcome exists. Results are on{" "}
          <Link href="/track" className="link-u text-bone hover:text-volt">
            /track
          </Link>
          .
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-bone">K3</strong>: every new KOL call in the HitShit feed. Window from the frozen K3 code with the caller&apos;s resolved
            history at that moment (<C>call ts ≤ now − 24h</C>). Scored 24 h later from 15-min CoinGecko candles with HitShit&apos;s exact
            time-to-peak code. <strong className="text-bone">Baseline</strong>: the all-KOL window of the same width (the pre-registered comparator). The
            headline counts calls by KOLs with ≥ 10 resolved calls (for others the window equals the baseline).
          </li>
          <li>
            <strong className="text-bone">C2</strong>: every new pump.fun graduation in the POD feed that has a graduation price, predicted within 55 min of
            graduation. Scored from 1-min CoinGecko candles with POD&apos;s exact rule: held = price 1 h after graduation above the graduation price.{" "}
            <strong className="text-bone">Baseline</strong>: always predicting the training base rate (27.2%). Metric: Brier skill score (the
            pre-registered one). Accuracy uses p ≥ 50% as a &ldquo;holds&rdquo; call.
          </li>
          <li>
            <strong className="text-bone">Append-only</strong>: predictions and outcomes live in two Supabase tables whose triggers block every UPDATE,
            DELETE and TRUNCATE. The public key can only read them. <C>predicted_at</C> is stamped by the database, and late inserts are rejected.
            Each row stores the git commit and a hash of the model and label code.
          </li>
          <li>
            <strong className="text-bone">No sampling</strong>: every event is logged. The CoinGecko cost was estimated at ~10k credits for the test,
            under the 25k budget. If a cap is ever hit, unresolved rows stay pending. They are never guessed. Missing candles or pools count as
            &ldquo;no data&rdquo;, shown separately.
          </li>
          <li>
            <strong className="text-bone">Gaps</strong>: if the logger is ever offline, events in that window are skipped, never backfilled (a late prediction
            would no longer come before the outcome), and the gap is listed at the top of{" "}
            <Link href="/track" className="link-u text-bone hover:text-volt">
              /track
            </Link>
            .
          </li>
        </ul>
      </Section>

      <Section id="hc" title="High-confidence calls (★)">
        <p>
          A separate, pre-registered test asked whether Wump can flag a subset of calls that is right more often. Rules were frozen on DEV data only,
          then scored once on TEST and once on CONFIRM. Both passed.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-bone">K3 ★ window</strong>: the caller has ≥ 10 resolved calls and the model&apos;s own window score{" "}
            <C>λ·(share of the caller&apos;s past peaks in the window) + (1 − λ)·(share of all callers&apos; peaks in it) ≥ 0.62</C>, with{" "}
            <C>λ = n/(n + 20)</C>. High-confidence calls (23% of calls): the KOL window caught the actual 24 h peak 64% of the time, vs 52% for a
            same-width generic window on the same 1,057 held-out calls (1.24×, 95% CI 1.11–1.43), and vs 57% for all calls. Confirmed on 409 later
            calls: 60% vs 46% (1.30×). Windows are still wide (median ≈ 1 h → 24 h on TEST), so this is timing placement, not precision. The gain over
            all calls was clear on TEST (+7 pp) but weak on CONFIRM (+5 pp, not significant two-sided).
          </li>
          <li>
            <strong className="text-bone">C2 ★ likely to hold</strong>: hold odds <C>p ≥ 0.50</C>. This is not the same as the HIGH bucket (≥ 0.40).
            When the hold odds were 50% or higher (15% of graduates), 72% held their graduation price 1 h later, vs 30% of all graduates (105
            held-out graduations). Confirmed on 74 later graduations: 62% vs 23%. Small n: the confirmation precision is only modestly above 50% (95% CI
            51–73%). The model was trained on ~8 days of pump.fun graduations.
          </li>
          <li>
            Honesty note: TEST and CONFIRM had already been used for the main K3/C2 tests, so their all-call metrics (and the C2 calibration deciles) had
            been seen. The selective metrics were computed once, after the rules were frozen on DEV. The live forward test on{" "}
            <Link href="/track" className="link-u text-bone hover:text-volt">
              /track
            </Link>{" "}
            is the truly fresh check. It applies the same frozen functions to the features stored with each prediction, and shows a live
            high-confidence score once ≥ 30 such rows have resolved.
          </li>
        </ul>
      </Section>

      <Section id="data" title="CoinGecko API & data sources">
        <p>
          <strong className="text-bone">CoinGecko API</strong> powers live market stats, pool liquidity, candlestick charts, pool-link resolution, and both
          upstream outcome labels (HitShit KOL <C>time_to_peak</C> and POD graduation <C>p0</C> / 1 h hold prices).
        </p>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="CoinGecko endpoints (scrolls sideways)">
          <table className="w-full text-left text-xs">
            <thead className="label text-[10px]">
              <tr>
                <th className="py-2 pr-3">CoinGecko endpoint</th>
                <th className="py-2 pr-3">What it powers</th>
                <th className="py-2 pr-3">Credits</th>
              </tr>
            </thead>
            <tbody className="text-bone/90">
              {[
                ["/onchain/networks/solana/tokens/{mint}?include=top_pools", "Live price, mcap, liquidity, 24h vol, top pool & DEX", "1"],
                ["/onchain/networks/solana/pools/{pool}/ohlcv/{tf}", "Token price chart candles + K3/C2 historical outcome scoring", "1"],
                ["/onchain/networks/solana/pools/{pool}", "Resolves pasted DexScreener / GeckoTerminal pool URLs", "0–1"],
                ["/onchain/networks/solana/pools/{pool}/ohlcv/minute", "Live forward test: scores every logged prediction (15-min candles for K3, 1-min for C2)", "1 per pool per pass"],
                ["/onchain/networks/solana/tokens/{mint}/pools", "Live forward test: pool for a token HitShit / POD hasn't cached", "≤ 1 per new token"],
                ["/key", "Monthly credit tracking and 80k budget guard", "0"],
              ].map(([e, u, c]) => (
                <tr key={e} className="border-t border-rule">
                  <td className="num py-1.5 pr-3">{e}</td>
                  <td className="py-1.5 pr-3 text-dust">{u}</td>
                  <td className="num py-1.5 pr-3">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-xs">
          <li>
            <strong className="text-bone">Helius (Solana RPC)</strong>: <C>getTransactionsForAddress</C> for C2 pre-graduation curve transfers; DAS{" "}
            <C>getAsset</C> for token metadata and logos.
          </li>
          <li>
            <strong className="text-bone">HitShit &amp; POD</strong> (read-only Supabase): public Telegram KOL calls + CoinGecko-scored 24 h outcomes;
            pump.fun graduations + CoinGecko 1 h hold labels.
          </li>
        </ul>
      </Section>

      <Section id="credits" title="Credits per token">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Credits per token (scrolls sideways)">
          <table className="w-full text-left text-xs">
            <thead className="label text-[10px]">
              <tr>
                <th className="py-2 pr-3">Part</th>
                <th className="py-2 pr-3">CoinGecko</th>
                <th className="py-2 pr-3">Helius</th>
                <th className="py-2 pr-3">Cache</th>
              </tr>
            </thead>
            <tbody className="text-bone/90">
              <tr className="border-t border-rule">
                <td className="py-1.5 pr-3">Live market stats &amp; OHLCV chart</td>
                <td className="num py-1.5 pr-3">2</td>
                <td className="num py-1.5 pr-3">1 (DAS)</td>
                <td className="py-1.5 pr-3 text-dust">20 min</td>
              </tr>
              <tr className="border-t border-rule">
                <td className="py-1.5 pr-3">Caller windows (K3)</td>
                <td className="num py-1.5 pr-3">0</td>
                <td className="num py-1.5 pr-3">0</td>
                <td className="py-1.5 pr-3 text-dust">in-DB (1 h refresh)</td>
              </tr>
              <tr className="border-t border-rule">
                <td className="py-1.5 pr-3">Hold odds (C2)</td>
                <td className="num py-1.5 pr-3">0</td>
                <td className="num py-1.5 pr-3">≈ 69 once</td>
                <td className="py-1.5 pr-3 text-dust">cached forever</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>A global budget guard caps CoinGecko calls at 80,000 credits; per-IP rate limits keep the service free for everyone.</p>
      </Section>

      <Section id="mcp" title="Free MCP endpoint">
        <p>
          <C>/api/mcp</C> speaks MCP over Streamable HTTP (JSON-RPC 2.0, read-only). Tool <C>token_report(mint)</C> returns live CoinGecko market stats,
          K3 caller windows, and C2 hold odds as JSON. Free, no key, 15 uncached / 60 total calls per hour per IP.
        </p>
        <pre tabIndex={0} aria-label="MCP request example" className="num overflow-x-auto border border-rule bg-ink p-4 text-[12px] text-tide">{MCP_EXAMPLE}</pre>
      </Section>

      <Section id="faq" title="FAQ">
        <p>
          <strong className="text-bone">Is this financial advice?</strong> No. These are tested past patterns with published error rates.
        </p>
        <p>
          <strong className="text-bone">Why are caller windows wide?</strong> Peak times vary a lot. The test proved per-caller placement beats a generic
          window, not minute-level precision.
        </p>
        <p>
          <strong className="text-bone">Why &ldquo;no data&rdquo; for hold odds?</strong> C2 only covers pump.fun graduates in the POD feed.
        </p>
        <p>
          <strong className="text-bone">Privacy?</strong> No logins, cookies, or wallets. IPs are SHA-256 hashed for rate limiting only.
        </p>
      </Section>
        </div>
      </div>
    </div>
  );
}
