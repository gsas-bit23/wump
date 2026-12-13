import type { Metadata } from "next";
import Link from "next/link";
import CgBadge from "@/components/CgBadge";
import R from "@/data/method-results.json";

export const metadata: Metadata = {
  title: "Accuracy — pre-registered results · wump",
  description:
    "Pre-registered held-out TEST and CONFIRM validation of Wump's shipped features: K3 caller dump-timing windows and C2 pump.fun graduation hold odds.",
};

const pct = (v: number | null | undefined, d = 0) => (v == null ? "–" : `${(v * 100).toFixed(d)}%`);
const x2 = (v: number | null | undefined) => (v == null ? "–" : `${v.toFixed(2)}×`);
const ci = (c: number[] | null | undefined, f: (v: number) => string = (v) => v.toFixed(2)) =>
  c && c.length === 2 ? `${f(c[0])}–${f(c[1])}` : "–";
const pv = (p: number | null | undefined) => (p == null ? "–" : p >= 0.995 ? "1.00" : p < 0.001 ? p.toFixed(4) : p.toFixed(3));
const mins = (m: number) => (m < 60 ? `${Math.round(m)} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`);
const sh = (c: string) => c.slice(0, 7);

function Badge({ label }: { label: string }) {
  return (
    <span className="rounded-full bg-lime/20 px-2 py-0.5 text-[10px] font-bold text-lime">
      {label}
    </span>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="whitespace-nowrap py-2 pr-3 text-left text-[11px] font-semibold uppercase tracking-wider text-mute">{children}</th>;
}
function Td({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <td className={`num whitespace-nowrap py-1.5 pr-3 text-xs text-fg/90 ${className}`}>{children}</td>;
}

export default function AccuracyPage() {
  const k3t = R.kol.test;
  const k3c = R.kol.confirm;
  const c2t = R.crowd.test;
  const c2c = R.crowd.confirm;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header + summary */}
      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-lime">Pre-registered validation</div>
            <h1 className="display mt-1 text-3xl text-fg sm:text-4xl">Does Wump actually work?</h1>
            <p className="mt-2 max-w-2xl text-sm text-mute">
              Both shipped features passed a pre-registered, time-ordered held-out test twice (TEST and CONFIRM). Every number below comes directly from{" "}
              <code className="num text-fg">src/data/method-results.json</code>.
            </p>
          </div>
          <CgBadge />
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-lime/40 bg-lime/10 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-lime">Caller timing (K3)</span>
              <Badge label="PASSED TEST + CONFIRM" />
            </div>
            <p className="mt-2 text-sm text-fg">
              Caller window caught the 24 h peak <strong>{pct(k3t.hit)}</strong> vs <strong>{pct(k3t.hitPooled)}</strong> for a same-width all-KOL window (
              <strong>{x2(k3t.lift)}</strong>, Holm p={pv(k3t.pHolm)}). Confirmed: <strong>{pct(k3c.hit)}</strong> vs{" "}
              <strong>{pct(k3c.hitPooled)}</strong> ({x2(k3c.lift)}, p={pv(k3c.p)}).
            </p>
          </div>
          <div className="rounded-2xl border border-lime/40 bg-lime/10 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-lime">Hold odds (C2)</span>
              <Badge label="PASSED TEST + CONFIRM" />
            </div>
            <p className="mt-2 text-sm text-fg">
              Brier skill <strong>+{pct(c2t.bss, 1)}</strong> over the base rate (AUC <strong>{c2t.auc.toFixed(2)}</strong>, Holm p={pv(c2t.pHolm)}).
              Confirmed: <strong>+{pct(c2c.bss, 1)}</strong>, AUC <strong>{c2c.auc.toFixed(2)}</strong> (p={pv(c2c.p)}).
            </p>
          </div>
        </div>
      </section>

      {/* Protocol */}
      <section className="card p-5 sm:p-6">
        <h2 className="display text-2xl text-fg">Method &amp; pre-registration</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-mute">
          <li>
            <strong className="text-fg">PREREG</strong> committed <code className="num text-fg">{sh(R.source.prereg.commit)}</code> at{" "}
            {R.source.prereg.at ? new Date(R.source.prereg.at).toISOString().replace(".000Z", "Z") : "–"}, before any outcome metric was computed:
            specifications, metrics, baselines, time splits, and pass rules.
          </li>
          <li>
            <strong className="text-fg">FREEZE</strong> committed <code className="num text-fg">{sh(R.source.freeze.commit)}</code> at{" "}
            {R.source.freeze.at ? new Date(R.source.freeze.at).toISOString().replace(".000Z", "Z") : "–"} with parameters tuned on DEV only, before any
            TEST or CONFIRM outcome was evaluated.
          </li>
          <li>
            Time-ordered splits <strong className="text-fg">DEV → TEST → CONFIRM</strong>. Holm multiple-testing correction applied on TEST; CONFIRM ran
            once on strictly later data.
          </li>
          <li>
            <strong className="text-fg">No look-ahead</strong>: KOL history uses only calls whose 24 h outcome resolved before the test call (scored from
            CoinGecko OHLCV); crowd features use only on-chain transactions before graduation (label scored from CoinGecko 1 h post-graduation candles).
          </li>
        </ul>
        <p className="mt-3 text-xs text-mute">
          Full protocol &amp; methodology:{" "}
          <a
            className="underline decoration-line underline-offset-2 hover:text-lime"
            href="https://github.com/gsas-bit23/wump/tree/main/docs/research"
            target="_blank"
            rel="noreferrer"
          >
            docs/research/
          </a>{" "}
          (PREREG &amp; FREEZE commits).
        </p>
      </section>

      {/* KOL K3 */}
      <section id="kol" className="card scroll-mt-20 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="display text-2xl text-fg">Caller timing windows (K3)</h2>
          <CgBadge />
        </div>
        <p className="mt-1 text-sm text-mute">
          {R.kol.data}. Hit = actual peak time fell inside the window. Comparator: the same-width all-KOL pooled window.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <Th>Split</Th>
                <Th>Calls / KOLs</Th>
                <Th>K3 hit</Th>
                <Th>Pooled hit</Th>
                <Th>Lift</Th>
                <Th>95% CI</Th>
                <Th>p</Th>
                <Th>Holm p</Th>
                <Th>vs random</Th>
                <Th>Result</Th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-line/60">
                <Td className="font-sans font-semibold">TEST (shrunk, n₀={R.kol.n0})</Td>
                <Td>
                  {k3t.nCalls.toLocaleString("en-US")} / {k3t.nKols}
                </Td>
                <Td>{pct(k3t.hit, 1)}</Td>
                <Td>{pct(k3t.hitPooled, 1)}</Td>
                <Td className="font-bold">{x2(k3t.lift)}</Td>
                <Td>{ci(k3t.ci95)}</Td>
                <Td>{pv(k3t.p)}</Td>
                <Td>{pv(k3t.pHolm)}</Td>
                <Td>{x2(k3t.liftVsRandom)}</Td>
                <Td>
                  <Badge label="PASS" />
                </Td>
              </tr>
              <tr className="border-t-2 border-line">
                <Td className="font-sans font-semibold text-lime">CONFIRM</Td>
                <Td>
                  {k3c.nCalls.toLocaleString("en-US")} / {k3c.nKols}
                </Td>
                <Td>{pct(k3c.hit, 1)}</Td>
                <Td>{pct(k3c.hitPooled, 1)}</Td>
                <Td className="font-bold">{x2(k3c.lift)}</Td>
                <Td>{ci(k3c.ci95)}</Td>
                <Td>{pv(k3c.p)}</Td>
                <Td>–</Td>
                <Td>{x2(k3c.liftVsRandom)}</Td>
                <Td>
                  <Badge label="HOLDS" />
                </Td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-mute">
          <li>
            Median K3 window on TEST: {mins(k3t.medianWindowMin![0])} → {mins(k3t.medianWindowMin![1])} after the call. Windows are wide; the proven edge
            is placement, not minute-level precision.
          </li>
          <li>
            Timing only — peak <em>size</em> is not supported (per-KOL median peak MAE was worse than the pooled median: ratio{" "}
            {R.kol.peakSize.confirm.ratio.toFixed(2)} on CONFIRM). Wump never predicts a target price.
          </li>
          <li>Confidence intervals are clustered by KOL. Calls on the same token can be correlated.</li>
        </ul>
      </section>

      {/* Crowd C2 */}
      <section id="crowd" className="card scroll-mt-20 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="display text-2xl text-fg">Will it hold? (C2 — pump.fun graduates)</h2>
          <CgBadge />
        </div>
        <p className="mt-1 text-sm text-mute">
          {R.crowd.data}. L2 logistic regression on POD + Helius pre-graduation features. Splits: DEV {R.crowd.splits.dev}, TEST {R.crowd.splits.test},
          CONFIRM {R.crowd.splits.confirm}.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <Th>Split</Th>
                <Th>n</Th>
                <Th>Brier</Th>
                <Th>Base-rate Brier</Th>
                <Th>Skill (BSS)</Th>
                <Th>95% CI</Th>
                <Th>p</Th>
                <Th>Holm p</Th>
                <Th>AUC</Th>
                <Th>Result</Th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-line/60">
                <Td className="font-sans font-semibold">TEST (C2 + Helius)</Td>
                <Td>{c2t.n}</Td>
                <Td>{c2t.brier.toFixed(4)}</Td>
                <Td>{c2t.brierBase.toFixed(4)}</Td>
                <Td className="font-bold">+{pct(c2t.bss, 1)}</Td>
                <Td>{ci(c2t.ci95, (v) => `+${pct(v, 1)}`)}</Td>
                <Td>{pv(c2t.p)}</Td>
                <Td>{pv(c2t.pHolm)}</Td>
                <Td>{c2t.auc.toFixed(3)}</Td>
                <Td>
                  <Badge label="PASS" />
                </Td>
              </tr>
              <tr className="border-t-2 border-line">
                <Td className="font-sans font-semibold text-lime">CONFIRM</Td>
                <Td>{c2c.n}</Td>
                <Td>{c2c.brier.toFixed(4)}</Td>
                <Td>{c2c.brierBase.toFixed(4)}</Td>
                <Td className="font-bold">+{pct(c2c.bss, 1)}</Td>
                <Td>{ci(c2c.ci95, (v) => `+${pct(v, 1)}`)}</Td>
                <Td>{pv(c2c.p)}</Td>
                <Td>–</Td>
                <Td>{c2c.auc.toFixed(3)}</Td>
                <Td>
                  <Badge label="HOLDS" />
                </Td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3 className="mt-5 text-sm font-bold uppercase tracking-wider text-fg">Calibration (CONFIRM deciles)</h3>
        <div className="mt-2 grid grid-cols-5 gap-1.5 sm:grid-cols-10">
          {R.crowd.calibrationConfirm.map((d, i) => (
            <div key={i} className="rounded-lg border border-line/70 bg-bg/50 px-1.5 py-1.5 text-center">
              <div className="num text-[11px] text-mute">said {pct(d.pred)}</div>
              <div className={`num text-sm font-bold ${Math.abs(d.obs - d.pred) > 0.12 ? "text-gold" : "text-fg"}`}>{pct(d.obs)}</div>
              <div className="num text-[10px] text-mute">n={d.n}</div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-mute">
          Top decile is well calibrated; the second-highest decile is over-confident (highlighted in gold). That is why Wump displays buckets rather than
          exact percentages: <strong className="text-fg">LOW</strong> p &lt; {R.crowd.displayBuckets.lowBelow}, <strong className="text-fg">MED</strong>{" "}
          {R.crowd.displayBuckets.lowBelow}–{R.crowd.displayBuckets.highFrom}, <strong className="text-fg">HIGH</strong> ≥{" "}
          {R.crowd.displayBuckets.highFrom}. On CONFIRM those buckets held {pct(R.crowd.displayBuckets.confirmObserved.low.rate)} /{" "}
          {pct(R.crowd.displayBuckets.confirmObserved.medium.rate)} / {pct(R.crowd.displayBuckets.confirmObserved.high.rate)} of the time.
        </p>
      </section>

      {/* Honest limits */}
      <section className="card p-5 sm:p-6">
        <h2 className="display text-2xl text-fg">Honest limits</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-mute">
          <li>
            <strong className="text-fg">Caller windows (K3)</strong>: windows are wide (median ~25m–9h); timing only, never peak size or price targets;
            covers public Telegram KOL channels (HitShit dataset, not X-only callers).
          </li>
          <li>
            <strong className="text-fg">Hold odds (C2)</strong>: trained on ~8 days of pump.fun graduations (Dec 5–13, 2026) from one launchpad with a
            single 1 h label; one upper decile was over-confident on CONFIRM. Tokens not in the POD feed show &ldquo;no data&rdquo;.
          </li>
          <li>Past patterns with known error rates — not financial advice.</li>
        </ul>
      </section>

      <p className="text-center text-xs text-mute">
        <Link href="/docs" className="underline decoration-line underline-offset-2 hover:text-lime">
          Methods, CoinGecko API &amp; MCP →
        </Link>
      </p>
    </div>
  );
}
