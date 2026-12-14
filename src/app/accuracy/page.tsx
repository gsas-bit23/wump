import type { Metadata } from "next";
import { canonical } from "@/lib/site";
import Link from "next/link";
import CgBadge from "@/components/CgBadge";
import KineticTitle from "@/components/motion/KineticTitle";
import CountUp from "@/components/motion/CountUp";
import { Reveal, RevealItem } from "@/components/motion/Reveal";
import ProofBars from "@/components/landing/ProofBars";
import CalibrationChart from "@/components/accuracy/CalibrationChart";
import R from "@/data/method-results.json";

export const metadata: Metadata = {
  title: "Accuracy — pre-registered results · wump",
  description:
    "Pre-registered held-out TEST and CONFIRM validation of Wump's shipped features: K3 caller dump-timing windows and C2 pump.fun graduation hold odds.",
  alternates: { canonical: canonical("/accuracy") },
  openGraph: { title: "Accuracy — pre-registered results · wump", description: "Pre-registered held-out TEST and CONFIRM validation of Wump's shipped features: K3 caller dump-timing windows and C2 pump.fun graduation hold odds.", type: "website", siteName: "wump", url: canonical("/accuracy") },
  twitter: { card: "summary_large_image", title: "Accuracy — pre-registered results · wump", description: "Pre-registered held-out TEST and CONFIRM validation of Wump's shipped features: K3 caller dump-timing windows and C2 pump.fun graduation hold odds." },
};

const pct = (v: number | null | undefined, d = 0) => (v == null ? "–" : `${(v * 100).toFixed(d)}%`);
const x2 = (v: number | null | undefined) => (v == null ? "–" : `${v.toFixed(2)}×`);
const ci = (c: number[] | null | undefined, f: (v: number) => string = (v) => v.toFixed(2)) =>
  c && c.length === 2 ? `${f(c[0])}–${f(c[1])}` : "–";
const pv = (p: number | null | undefined) => (p == null ? "–" : p >= 0.995 ? "1.00" : p < 0.001 ? p.toFixed(4) : p.toFixed(3));
const mins = (m: number) => (m < 60 ? `${Math.round(m)} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`);
const sh = (c: string) => c.slice(0, 7);

function Badge({ label }: { label: string }) {
  return <span className="inline-block border border-volt px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.08em] text-volt">{label}</span>;
}

function Stamp({ label }: { label: string }) {
  return (
    <span className="stamp inline-block -rotate-6 border-2 border-volt px-2 py-1 font-mono text-[11px] font-extrabold tracking-[0.12em] text-volt" aria-label={label}>
      {label}
    </span>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="label whitespace-nowrap py-2 pr-3 text-left text-[10px]">{children}</th>;
}
function Td({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <td className={`num whitespace-nowrap py-2 pr-3 text-xs text-bone/90 ${className}`}>{children}</td>;
}

export default function AccuracyPage() {
  const k3t = R.kol.test;
  const k3c = R.kol.confirm;
  const c2t = R.crowd.test;
  const c2c = R.crowd.confirm;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
      {/* Header + summary */}
      <section className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="label fade-up text-molten">Pre-registered validation</div>
            <KineticTitle
              className="display mt-3 text-[clamp(3.2rem,10vw,7.5rem)]"
              lines={[{ text: "Does it" }, { text: "actually work?", className: "text-volt" }]}
            />
            <p className="fade-up mt-4 max-w-2xl text-sm text-dust sm:text-base" style={{ ["--d" as string]: "350ms" }}>
              Both shipped features passed a pre-registered, time-ordered held-out test twice (TEST and CONFIRM). Every number below comes directly from{" "}
              <code className="num text-bone">src/data/method-results.json</code>.
            </p>
          </div>
          <CgBadge />
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="panel fade-up p-5 sm:p-6" style={{ ["--d" as string]: "250ms" }}>
            <div className="flex items-start justify-between gap-3">
              <span className="label text-tide">Caller timing (K3)</span>
              <Stamp label="PASSED TEST + CONFIRM" />
            </div>
            <div className="mt-5">
              <ProofBars
                rows={[
                  { label: "Caller window · TEST", value: k3t.hit, accent: true },
                  { label: "Same-width all-KOL window", value: k3t.hitPooled },
                ]}
              />
            </div>
            <p className="mt-4 text-sm text-dust">
              <strong className="text-bone">{x2(k3t.lift)}</strong> lift, Holm p={pv(k3t.pHolm)}. Confirmed: <strong className="text-bone">{pct(k3c.hit)}</strong> vs{" "}
              <strong className="text-bone">{pct(k3c.hitPooled)}</strong> ({x2(k3c.lift)}, p={pv(k3c.p)}).
            </p>
          </div>
          <div className="panel fade-up p-5 sm:p-6" style={{ ["--d" as string]: "350ms" }}>
            <div className="flex items-start justify-between gap-3">
              <span className="label text-volt">Hold odds (C2)</span>
              <Stamp label="PASSED TEST + CONFIRM" />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-6">
              <div>
                <div className="label">Brier skill · TEST</div>
                <CountUp value={c2t.bss * 100} decimals={1} prefix="+" suffix="%" className="display mt-1 block text-5xl text-volt sm:text-6xl" />
              </div>
              <div>
                <div className="label">AUC · TEST</div>
                <CountUp value={c2t.auc} decimals={2} className="display mt-1 block text-5xl text-bone sm:text-6xl" />
              </div>
            </div>
            <p className="mt-4 text-sm text-dust">
              Over the base rate, Holm p={pv(c2t.pHolm)}. Confirmed: <strong className="text-bone">+{pct(c2c.bss, 1)}</strong>, AUC{" "}
              <strong className="text-bone">{c2c.auc.toFixed(2)}</strong> (p={pv(c2c.p)}).
            </p>
          </div>
        </div>
      </section>

      {/* Protocol */}
      <Reveal as="section" className="panel p-5 sm:p-7">
        <RevealItem>
          <h2 className="display text-4xl">
            Method &amp; <span className="serif text-molten">pre-registration</span>
          </h2>
        </RevealItem>
        <ol className="mt-5 grid gap-px border border-rule bg-rule md:grid-cols-2">
          {[
            [
              "PREREG",
              <>
                committed <code className="num text-bone">{sh(R.source.prereg.commit)}</code> at{" "}
                {R.source.prereg.at ? new Date(R.source.prereg.at).toISOString().replace(".000Z", "Z") : "–"}, before any outcome metric was computed:
                specifications, metrics, baselines, time splits, and pass rules.
              </>,
            ],
            [
              "FREEZE",
              <>
                committed <code className="num text-bone">{sh(R.source.freeze.commit)}</code> at{" "}
                {R.source.freeze.at ? new Date(R.source.freeze.at).toISOString().replace(".000Z", "Z") : "–"} with parameters tuned on DEV only, before any
                TEST or CONFIRM outcome was evaluated.
              </>,
            ],
            ["DEV → TEST → CONFIRM", <>Time-ordered splits. Holm multiple-testing correction applied on TEST; CONFIRM ran once on strictly later data.</>],
            [
              "NO LOOK-AHEAD",
              <>
                KOL history uses only calls whose 24 h outcome resolved before the test call (scored from CoinGecko OHLCV); crowd features use only on-chain
                transactions before graduation (label scored from CoinGecko 1 h post-graduation candles).
              </>,
            ],
          ].map(([k, v], i) => (
            <li key={i} className="bg-ink-2 p-4">
              <div className="flex items-center gap-3">
                <span className="num text-xs text-molten">0{i + 1}</span>
                <span className="label text-bone">{k}</span>
              </div>
              <p className="mt-2 text-sm text-dust">{v}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-dust">
          Full protocol &amp; methodology:{" "}
          <a className="link-u text-bone hover:text-volt" href="https://github.com/gsas-bit23/wump/tree/main/docs/research" target="_blank" rel="noreferrer">
            docs/research/
          </a>{" "}
          (PREREG &amp; FREEZE commits).
        </p>
      </Reveal>

      {/* KOL K3 */}
      <section id="kol" className="panel scroll-mt-20 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="display text-4xl">
            Caller timing <span className="serif text-tide">windows</span> <span className="label align-middle">K3</span>
          </h2>
          <CgBadge />
        </div>
        <p className="mt-2 text-sm text-dust">
          {R.kol.data}. Hit = actual peak time fell inside the window. Comparator: the same-width all-KOL pooled window.
        </p>
        <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Caller timing (K3) results table (scrolls sideways)">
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
              <tr className="border-t border-rule">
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
              <tr className="border-t-2 border-bone/30">
                <Td className="font-sans font-semibold text-volt">CONFIRM</Td>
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
        <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-dust">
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
      <section id="crowd" className="panel scroll-mt-20 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="display text-4xl">
            Will it <span className="serif text-volt">hold?</span> <span className="label align-middle">C2 · pump.fun graduates</span>
          </h2>
          <CgBadge />
        </div>
        <p className="mt-2 text-sm text-dust">
          {R.crowd.data}. L2 logistic regression on POD + Helius pre-graduation features. Splits: DEV {R.crowd.splits.dev}, TEST {R.crowd.splits.test},
          CONFIRM {R.crowd.splits.confirm}.
        </p>
        <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Hold odds (C2) results table (scrolls sideways)">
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
              <tr className="border-t border-rule">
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
              <tr className="border-t-2 border-bone/30">
                <Td className="font-sans font-semibold text-volt">CONFIRM</Td>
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

        <h3 className="label mt-8 text-bone">Calibration · CONFIRM deciles</h3>
        <div className="mt-4">
          <CalibrationChart deciles={R.crowd.calibrationConfirm} />
        </div>
        <p className="mt-3 text-xs text-dust">
          Top decile is well calibrated; the second-highest decile is over-confident (highlighted in gold). That is why Wump displays buckets rather than
          exact percentages: <strong className="text-bone">LOW</strong> p &lt; {R.crowd.displayBuckets.lowBelow}, <strong className="text-bone">MED</strong>{" "}
          {R.crowd.displayBuckets.lowBelow}–{R.crowd.displayBuckets.highFrom}, <strong className="text-bone">HIGH</strong> ≥{" "}
          {R.crowd.displayBuckets.highFrom}. On CONFIRM those buckets held {pct(R.crowd.displayBuckets.confirmObserved.low.rate)} /{" "}
          {pct(R.crowd.displayBuckets.confirmObserved.medium.rate)} / {pct(R.crowd.displayBuckets.confirmObserved.high.rate)} of the time (each CONFIRM decile counted in the bucket of its mean prediction).
        </p>
      </section>

      {/* Honest limits */}
      <section className="border border-dashed border-amber/50 p-5 sm:p-7">
        <h2 className="display text-4xl">
          Honest <span className="serif text-amber">limits</span>
        </h2>
        <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-dust">
          <li>
            <strong className="text-bone">Caller windows (K3)</strong>: windows are wide (median ~25m–9h); timing only, never peak size or price targets;
            covers public Telegram KOL channels (HitShit dataset, not X-only callers).
          </li>
          <li>
            <strong className="text-bone">Hold odds (C2)</strong>: trained on ~8 days of pump.fun graduations (Dec 5–13, 2026) from one launchpad with a
            single 1 h label; one upper decile was over-confident on CONFIRM. Tokens not in the POD feed show &ldquo;no data&rdquo;.
          </li>
          <li>Past patterns with known error rates — not financial advice.</li>
        </ul>
      </section>

      <p className="text-center text-xs text-dust">
        <Link href="/docs" className="link-u label text-bone hover:text-volt">
          Methods, CoinGecko API &amp; MCP →
        </Link>
      </p>
    </div>
  );
}
