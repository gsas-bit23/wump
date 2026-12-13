import type { Metadata } from "next";
import Link from "next/link";
import CgBadge from "@/components/CgBadge";
import R from "@/data/method-results.json";

export const metadata: Metadata = {
  title: "Accuracy — pre-registered results · wump",
  description:
    "Pre-registered backtest of every Wump layer: KOL timing windows and pump.fun hold odds passed held-out TEST and CONFIRM; whale exit levels did not beat random.",
};

const pct = (v: number | null | undefined, d = 0) => (v == null ? "–" : `${(v * 100).toFixed(d)}%`);
const x2 = (v: number | null | undefined) => (v == null ? "–" : `${v.toFixed(2)}×`);
const ci = (c: number[] | null | undefined, f: (v: number) => string = (v) => v.toFixed(2)) =>
  c && c.length === 2 ? `${f(c[0])}–${f(c[1])}` : "–";
const pv = (p: number | null | undefined) => (p == null ? "–" : p >= 0.995 ? "1.00" : p < 0.001 ? p.toFixed(4) : p.toFixed(3));
const mins = (m: number) => (m < 60 ? `${Math.round(m)} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`);
const sh = (c: string) => c.slice(0, 7);

function Pass({ ok, label }: { ok: boolean; label?: string }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ok ? "bg-lime/20 text-lime" : "bg-pink/15 text-pink"}`}>
      {label ?? (ok ? "PASS" : "FAIL")}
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
  const k3t = R.kol.test.find((r) => r.id === "K3")!;
  const k3c = R.kol.confirm;
  const c2t = R.crowd.test.find((r) => r.id === "C2")!;
  const c2c = R.crowd.confirm;
  const v7 = R.whale.v7;
  const fr = R.firstRound;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header + verdict */}
      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-lime">Pre-registered backtest</div>
            <h1 className="display mt-1 text-3xl text-fg sm:text-4xl">Does Wump actually work?</h1>
            <p className="mt-2 max-w-2xl text-sm text-mute">
              Two layers passed a pre-registered test on held-out data, twice. One did not. Every number below is generated from the research
              result files (<code className="num text-fg">src/data/method-results.json</code>).
            </p>
          </div>
          <CgBadge />
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-lime/40 bg-lime/10 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-lime">Caller timing (K3)</span>
              <Pass ok label="WIN" />
            </div>
            <p className="mt-2 text-sm text-fg">
              Caller window caught the 24 h peak <strong>{pct(k3t.hit)}</strong> vs <strong>{pct(k3t.hitPooled)}</strong> for a same-width all-KOL window (
              {x2(k3t.lift)}). Confirmed: {pct(k3c.hit)} vs {pct(k3c.hitPooled)}.
            </p>
          </div>
          <div className="rounded-2xl border border-lime/40 bg-lime/10 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-lime">Hold odds (C2)</span>
              <Pass ok label="WIN" />
            </div>
            <p className="mt-2 text-sm text-fg">
              Brier score <strong>{pct(c2t.bss)}</strong> better than the base rate (AUC {c2t.auc.toFixed(2)}). Confirmed: {pct(c2c.bss)}, AUC{" "}
              {c2c.auc.toFixed(2)}.
            </p>
          </div>
          <div className="rounded-2xl border border-pink/40 bg-pink/10 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-pink">Whale exit levels</span>
              <Pass ok={false} label="NO WIN" />
            </div>
            <p className="mt-2 text-sm text-fg">
              All 10 price variants were <strong>below</strong> random zones of equal width ({x2(Math.min(...R.whale.test.filter((r) => r.id !== "V7").map((r) => r.lift)))}–
              {x2(Math.max(...R.whale.test.filter((r) => r.id !== "V7").map((r) => r.lift)))}). Shown as history only.
            </p>
          </div>
        </div>
      </section>

      {/* Protocol */}
      <section className="card p-5 sm:p-6">
        <h2 className="display text-2xl text-fg">Protocol</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-mute">
          <li>
            <strong className="text-fg">PREREG</strong> committed <code className="num text-fg">{sh(R.source.prereg.commit)}</code> at{" "}
            {R.source.prereg.at ? new Date(R.source.prereg.at).toISOString().replace(".000Z", "Z") : "–"}, before any outcome was computed: variants,
            metrics, baselines, splits and pass rules.
          </li>
          <li>
            <strong className="text-fg">FREEZE</strong> committed <code className="num text-fg">{sh(R.source.freeze.commit)}</code> at{" "}
            {R.source.freeze.at ? new Date(R.source.freeze.at).toISOString().replace(".000Z", "Z") : "–"} with parameters tuned on DEV only, before any
            TEST/CONFIRM outcome was fetched. The scripts refuse TEST/CONFIRM without it.
          </li>
          <li>
            Time-ordered splits <strong className="text-fg">DEV → TEST → CONFIRM</strong>. TEST ran once for every variant; CONFIRM ran once, for the single
            best TEST variant per layer. Holm correction within each layer.
          </li>
          <li>
            No look-ahead: KOL history uses only calls whose 24 h outcome was resolved before the test call; crowd features use only transactions before
            graduation; whale holders and habits are rebuilt on-chain as of the snapshot.
          </li>
        </ul>
        <p className="mt-3 text-xs text-mute">
          Full documents:{" "}
          <a className="underline decoration-line underline-offset-2 hover:text-lime" href="https://github.com/gsas-bit23/wump/tree/main/docs/research">
            docs/research
          </a>{" "}
          (PREREG, FREEZE, METHOD-RESULTS).
        </p>
      </section>

      {/* KOL */}
      <section id="kol" className="card scroll-mt-20 p-5 sm:p-6">
        <h2 className="display text-2xl text-fg">Caller timing windows</h2>
        <p className="mt-1 text-sm text-mute">
          {R.kol.data}. Hit = the actual peak time fell inside the window. Comparator: the all-KOL window of the same width.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <Th>Variant</Th>
                <Th>Calls / KOLs</Th>
                <Th>Hit</Th>
                <Th>All-KOL hit</Th>
                <Th>Lift</Th>
                <Th>95% CI</Th>
                <Th>p</Th>
                <Th>Holm p</Th>
                <Th>vs random</Th>
                <Th>Result</Th>
              </tr>
            </thead>
            <tbody>
              {R.kol.test.map((r) => (
                <tr key={r.id} className="border-t border-line/60">
                  <Td className="font-sans font-semibold">
                    {r.id === "K1" ? "K1 per-KOL IQR" : r.id === "K2" ? "K2 per-KOL HDR50" : "K3 shrunk per-KOL window (n₀=20)"}
                  </Td>
                  <Td>
                    {r.nCalls.toLocaleString("en-US")} / {r.nKols}
                  </Td>
                  <Td>{pct(r.hit, 1)}</Td>
                  <Td>{pct(r.hitPooled, 1)}</Td>
                  <Td className="font-bold">{x2(r.lift)}</Td>
                  <Td>{ci(r.ci95)}</Td>
                  <Td>{pv(r.p)}</Td>
                  <Td>{pv(r.pHolm)}</Td>
                  <Td>{x2(r.liftVsRandom)}</Td>
                  <Td>{r.id === "K3" ? <Pass ok /> : <Pass ok={false} label={r.id === "K2" ? "FAIL (CI < 1.10)" : "FAIL"} />}</Td>
                </tr>
              ))}
              <tr className="border-t-2 border-line">
                <Td className="font-sans font-semibold text-lime">K3 CONFIRM</Td>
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
                  <Pass ok label="HOLDS" />
                </Td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-mute">
          <li>
            Median K3 window on TEST: {mins(k3t.medianWindowMin![0])} → {mins(k3t.medianWindowMin![1])} after the call. Windows are wide; the gain is in
            placement, not precision.
          </li>
          <li>
            Peak <em>size</em> was not supported: the per-KOL median peak was worse than the all-KOL median (error ratio {R.kol.peakSize.confirm.ratio.toFixed(2)}{" "}
            on CONFIRM). Wump shows timing only.
          </li>
          <li>CI clustered by KOL. Calls on the same token are correlated.</li>
        </ul>
      </section>

      {/* Crowd */}
      <section id="crowd" className="card scroll-mt-20 p-5 sm:p-6">
        <h2 className="display text-2xl text-fg">Will it hold? (pump.fun graduates)</h2>
        <p className="mt-1 text-sm text-mute">
          {R.crowd.data}. L2 logistic regression on features known at graduation. Splits: DEV {R.crowd.splits.dev}, TEST {R.crowd.splits.test}, CONFIRM{" "}
          {R.crowd.splits.confirm}.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <Th>Model</Th>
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
              {R.crowd.test.map((r) => (
                <tr key={r.id} className="border-t border-line/60">
                  <Td className="font-sans font-semibold">{r.id === "C1" ? "C1 POD features" : "C2 + on-chain (Helius)"}</Td>
                  <Td>{r.n}</Td>
                  <Td>{r.brier.toFixed(4)}</Td>
                  <Td>{r.brierBase.toFixed(4)}</Td>
                  <Td className="font-bold">{pct(r.bss, 1)}</Td>
                  <Td>{ci(r.ci95, (v) => pct(v, 1))}</Td>
                  <Td>{pv(r.p)}</Td>
                  <Td>{pv(r.pHolm)}</Td>
                  <Td>{r.auc.toFixed(3)}</Td>
                  <Td>
                    <Pass ok label={r.id === "C2" ? "PASS (best)" : "PASS"} />
                  </Td>
                </tr>
              ))}
              <tr className="border-t-2 border-line">
                <Td className="font-sans font-semibold text-lime">C2 CONFIRM</Td>
                <Td>{c2c.n}</Td>
                <Td>{c2c.brier.toFixed(4)}</Td>
                <Td>{c2c.brierBase.toFixed(4)}</Td>
                <Td className="font-bold">{pct(c2c.bss, 1)}</Td>
                <Td>{ci(c2c.ci95, (v) => pct(v, 1))}</Td>
                <Td>{pv(c2c.p)}</Td>
                <Td>–</Td>
                <Td>{c2c.auc.toFixed(3)}</Td>
                <Td>
                  <Pass ok label="HOLDS" />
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
          Top decile is well calibrated; the second-highest is over-confident (gold). That is why Wump shows buckets, not percentages:{" "}
          <strong className="text-fg">LOW</strong> p &lt; {R.crowd.displayBuckets.lowBelow}, <strong className="text-fg">MED</strong>{" "}
          {R.crowd.displayBuckets.lowBelow}–{R.crowd.displayBuckets.highFrom}, <strong className="text-fg">HIGH</strong> ≥ {R.crowd.displayBuckets.highFrom}. On
          CONFIRM those buckets held {pct(R.crowd.displayBuckets.confirmObserved.low.rate)} / {pct(R.crowd.displayBuckets.confirmObserved.medium.rate)} /{" "}
          {pct(R.crowd.displayBuckets.confirmObserved.high.rate)} of the time (grouped by decile). The thresholds are a display choice; the tested claim is the
          Brier/AUC line. Caveat: trained on ~8 days of graduations from one launchpad.
        </p>
      </section>

      {/* Whale */}
      <section id="whales" className="card scroll-mt-20 p-5 sm:p-6">
        <h2 className="display text-2xl text-fg">Whale exit levels: no win</h2>
        <p className="mt-1 text-sm text-mute">
          {R.whale.universe}. Holders and their habits rebuilt on-chain from Helius as of the snapshot. Splits: DEV {R.whale.splits.dev}, TEST{" "}
          {R.whale.splits.test}, CONFIRM {R.whale.splits.confirm} tokens. Capture = share of the holders&apos; sell USD (next 7 days) that fell inside the
          predicted zones; lift = capture ÷ capture of 1,000 random zone sets with the same widths.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <Th>Variant</Th>
                <Th>n</Th>
                <Th>Capture</Th>
                <Th>Random</Th>
                <Th>Lift</Th>
                <Th>95% CI</Th>
                <Th>raw p</Th>
                <Th>Holm p</Th>
                <Th>Near-T0 random</Th>
                <Th>Result</Th>
              </tr>
            </thead>
            <tbody>
              {R.whale.test.map((r) => (
                <tr key={r.id} className="border-t border-line/60">
                  <Td className="font-sans font-semibold">{r.label}</Td>
                  <Td>{r.n}</Td>
                  <Td>
                    {r.capture.toFixed(3)}
                    {r.densityWeighted ? "*" : ""}
                  </Td>
                  <Td>
                    {r.random.toFixed(3)}
                    {r.densityWeighted ? "*" : ""}
                  </Td>
                  <Td className="font-bold">{x2(r.lift)}</Td>
                  <Td>{ci(r.ci95)}</Td>
                  <Td>{pv(r.p)}</Td>
                  <Td>{pv(r.pHolm)}</Td>
                  <Td>{x2(r.b2Lift)}</Td>
                  <Td>{r.id === "V7" ? <Pass ok label="rule ✓ / qualifier ✗" /> : <Pass ok={r.pass} />}</Td>
                </tr>
              ))}
              <tr className="border-t border-line/60">
                <Td className="font-sans text-mute">Control: population multiple</Td>
                <Td>{R.whale.controlPpop.n}</Td>
                <Td>–</Td>
                <Td>–</Td>
                <Td>{x2(R.whale.controlPpop.lift)}</Td>
                <Td>{ci(R.whale.controlPpop.ci95)}</Td>
                <Td>{pv(R.whale.controlPpop.p)}</Td>
                <Td>–</Td>
                <Td>–</Td>
                <Td>control</Td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-[11px] text-mute">* V6 uses density-weighted capture, which can exceed 1.</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs text-mute">
          <li>
            Wallet-specific habits add nothing over a population constant: V1d vs the population multiple {x2(R.whale.habitVsPpop.V1d.ratio)} [
            {ci(R.whale.habitVsPpop.V1d.ci95)}], V2 {x2(R.whale.habitVsPpop.V2.ratio)} [{ci(R.whale.habitVsPpop.V2.ci95)}].
          </li>
          <li>
            Why: at the snapshot {pct(R.whale.descriptive.holdersUnderwaterAtT0)} of top holders were underwater; they sold at market, not at habit levels (
            {pct(R.whale.descriptive.shareSoldBelowOwnCost)} of sell USD was below the seller&apos;s own cost).
          </li>
          <li>
            Small segments above $100k mcap looked better (n = {R.whale.segments["mcap100k-1M"].n} and {R.whale.segments["mcap>=1M"].n}); that is a
            hypothesis for a larger-cap follow-up, not a result.
          </li>
        </ul>

        <div className="mt-4 rounded-xl border border-line bg-bg/50 p-4 text-xs text-mute">
          <strong className="text-fg">About V7 (time windows).</strong> V7 placed time windows from each holder&apos;s past holding times. It passed the rule
          as written: {pct(v7.test.capture)} of top-holder sell volume fell inside its windows vs {pct(v7.test.random)} for random windows of equal total width (
          {x2(v7.test.lift)}, Holm p {pv(v7.test.pHolm)}; CONFIRM {x2(v7.confirm.lift)} on {v7.confirm.n} tokens). But it failed the qualifier frozen before
          TEST: a naive window of the same width placed right after the snapshot caught {pct(v7.testVsNow.captureNow)} (V7 ÷ naive ={" "}
          {x2(v7.testVsNow.ratio)} [{ci(v7.testVsNow.ci95)}]; CONFIRM {x2(v7.confirm.ratioVsNow)}). So the data only says top holders sell soon after the
          snapshot. It is not a habit edge, and Wump does not use it.
        </div>
      </section>

      {/* Limitations */}
      <section className="card p-5 sm:p-6">
        <h2 className="display text-2xl text-fg">Limitations</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-mute">
          <li>Callers: Telegram KOLs only (HitShit dataset); time-to-peak uses candle granularity; windows are wide (often minutes to hours).</li>
          <li>Hold odds: ~8 days of pump.fun graduations, one label (1 h). On-chain features are proxies from large curve transfers.</li>
          <li>
            Whales: tested on fresh pump.fun graduates 1–3 days after graduation; mid-caps were not tested. Sells after transfers to other wallets or CEXs are
            not observed.
          </li>
          <li>Past patterns are not financial advice.</li>
        </ul>
      </section>

      {/* History */}
      {fr && (
        <section className="card p-5 sm:p-6">
          <h2 className="display text-2xl text-fg">History: first-round backtest</h2>
          <p className="mt-1 text-sm text-mute">
            Run <code className="num text-fg">{fr.runId}</code> ({fr.computedAt.slice(0, 16).replace("T", " ")} UTC), before the pre-registered research. It
            found no edge, which is why the method was redone.
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-mute">
            <li>
              Whale walls ({fr.whale.nTokens} tokens, ±{Math.round(fr.whale.bandPct * 100)}% band): {pct(fr.whale.share, 1)} of sell volume vs{" "}
              {pct(fr.whale.random, 1)} random → {x2(fr.whale.lift)} [{ci(fr.whale.ci95)}].
            </li>
            <li>
              KOL IQR windows ({fr.kol.nEvents.toLocaleString("en-US")} calls): {pct(fr.kol.hit, 1)} vs {pct(fr.kol.baseline, 1)} → {x2(fr.kol.lift)}.
            </li>
            <li>
              Cohort hold odds ({fr.crowd.n} graduations): Brier {fr.crowd.brier.toFixed(4)} vs {fr.crowd.naive.toFixed(4)} naive (skill{" "}
              {pct(fr.crowd.bss, 1)}).
            </li>
          </ul>
        </section>
      )}

      <p className="text-center text-xs text-mute">
        <Link href="/docs" className="underline decoration-line underline-offset-2 hover:text-lime">
          Methods &amp; data sources →
        </Link>
      </p>
    </div>
  );
}
