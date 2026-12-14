import type { Metadata } from "next";
import { canonical } from "@/lib/site";
import Link from "next/link";
import CgBadge from "@/components/CgBadge";
import CountUp from "@/components/motion/CountUp";
import KineticTitle from "@/components/motion/KineticTitle";
import { HOLD_LABEL } from "@/lib/crowd";
import { c2HighConfidence, k3HighConfidenceFromScore } from "@/lib/selective";
import {
  c2Score,
  HC_MIN_N,
  fmtAgo,
  fmtOffset,
  fmtGapRange,
  fmtPkt,
  gapCause,
  getPaperData,
  k3Score,
  type PaperGap,
  type PaperResolvedItem,
  type PaperSummaryRow,
} from "@/lib/paper";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Track record — live forward test · wump",
  description:
    "Every Wump prediction is logged before the outcome exists and scored later. Live hit rates vs baselines.",
  alternates: { canonical: canonical("/track") },
  openGraph: { title: "Track record — live forward test · wump", description: "Every Wump prediction is logged before the outcome exists and scored later. Live hit rates vs baselines.", type: "website", siteName: "wump", url: canonical("/track") },
  twitter: { card: "summary_large_image", title: "Track record — live forward test · wump", description: "Every Wump prediction is logged before the outcome exists and scored later. Live hit rates vs baselines." },
};

const pct = (v: number | null | undefined, d = 0) => (v == null ? "–" : `${(v * 100).toFixed(d)}%`);
const short = (m: string) => `${m.slice(0, 4)}…${m.slice(-4)}`;
const sym = (symbol: string | null, mint: string) => (symbol ? `$${symbol.replace(/^\$+/, "")}` : short(mint));

function Mark({ ok }: { ok: boolean | null }) {
  if (ok == null) return <span className="text-dust">–</span>;
  return ok ? (
    <span className="inline-flex h-5 w-5 items-center justify-center bg-volt font-mono text-xs font-bold text-ink" aria-label="right">✓</span>
  ) : (
    <span className="inline-flex h-5 w-5 items-center justify-center border border-molten font-mono text-xs font-bold text-molten" aria-label="wrong">✗</span>
  );
}

function Pending({ row, horizon }: { row: PaperSummaryRow | null; horizon: string }) {
  const n = row?.n_pending ?? 0;
  if (!row) return <p className="mt-4 text-sm text-dust">Collecting — waiting for the first event.</p>;
  return (
    <div className="mt-5">
      <div className="relative h-[6px] overflow-hidden bg-ink-3" aria-hidden="true">
        <span className="scan-bar absolute inset-y-0 left-0 block w-1/3 bg-molten" />
      </div>
    <p className="mt-3 text-sm text-dust">
      Collecting — <strong className="text-fg">{n}</strong> prediction{n === 1 ? "" : "s"} pending
      {row.next_resolve_after ? (
        <>
          , first results <strong className="text-fg">{fmtPkt(row.next_resolve_after)}</strong> ({fmtAgo(row.next_resolve_after)})
        </>
      ) : null}
      . Each resolves {horizon} after the event.
    </p>
    </div>
  );
}

/** Honest note for logger outages (wump_kv paper_state.gaps): events in them were skipped, never backfilled. */
function GapNote({ gaps }: { gaps: PaperGap[] }) {
  if (!gaps.length) return null;
  return (
    <div role="note" className="fade-up mt-5 max-w-3xl border border-amber/50 px-3 py-2.5 text-sm" style={{ ["--d" as string]: "500ms" }}>
      <div className="label text-[10px] text-amber">Data gap{gaps.length > 1 ? "s" : ""} · both sections</div>
      {gaps.map((g) => {
        const cause = gapCause(g.reason);
        return (
          <p key={g.from} className="mt-1 text-dust">
            Logger offline <strong className="num font-semibold text-bone">{fmtGapRange(g)}</strong>
            {cause ? ` (${cause})` : ""}.{" "}
            {g.to ? "Calls and graduations in that window weren’t logged or backfilled." : "New calls and graduations aren’t being logged right now."}
          </p>
        );
      })}
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  accent = false,
  n,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
  n?: { value: number; decimals?: number; prefix?: string; suffix?: string };
}) {
  return (
    <div className="border-l border-rule px-4 py-3 first:border-l-0">
      <div className="label text-[10px]">{label}</div>
      {n ? (
        <CountUp value={n.value} decimals={n.decimals} prefix={n.prefix} suffix={n.suffix} className={`display mt-1 block text-5xl ${accent ? "text-volt" : "text-bone"}`} />
      ) : (
        <div className={`display mt-1 text-5xl ${accent ? "text-volt" : "text-bone"}`}>{value}</div>
      )}
      {sub ? <div className="mt-1 text-[11px] text-dust">{sub}</div> : null}
    </div>
  );
}

function Footnote({ row, scored }: { row: PaperSummaryRow | null; scored: number }) {
  if (!row) return null;
  return (
    <div className="num mt-3 text-[11px] text-dust">
      {row.n_predictions} logged · {row.n_pending} pending · {row.n_resolved} resolved · {row.n_no_data} no data
      {scored > 0 && scored < 30 ? <span className="text-amber"> · early: n = {scored} is too small to read much into</span> : null}
    </div>
  );
}

function HcPanel({ title, n, main, sub }: { title: string; n: number; main: string | null; sub: string | null }) {
  return (
    <div className="relative mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border border-amber/50 px-3 py-2.5 text-sm">
      <span className="label text-[10px] text-amber">★ High-confidence only</span>
      <span className="text-[11px] text-dust">{title}</span>
      {n >= HC_MIN_N && main ? (
        <>
          <span className="num font-bold text-bone">{main}</span>
          {sub ? <span className="num text-xs text-dust">{sub}</span> : null}
          <span className="num text-xs text-dust">n = {n}</span>
        </>
      ) : (
        <span className="num flex items-center gap-2 text-xs text-dust">
          collecting
          <span className="relative inline-block h-[4px] w-24 bg-ink-3" aria-hidden="true">
            <span className="absolute inset-y-0 left-0 bg-amber" style={{ width: `${Math.min(100, (n / HC_MIN_N) * 100)}%` }} />
          </span>
          n = {n} / {HC_MIN_N}
        </span>
      )}
    </div>
  );
}

function K3Row({ r, names, i }: { r: PaperResolvedItem; names: Record<string, string>; i: number }) {
  const p = r.p;
  return (
    <tr className="fade-up border-t border-rule" style={{ ["--d" as string]: `${200 + i * 40}ms` }}>
      <td className="py-2 pr-3">
        <Link href={`/t/${p.mint}`} className="link-u font-semibold text-bone hover:text-volt">
          {sym(p.symbol, p.mint)}
        </Link>
        {k3HighConfidenceFromScore(p.k3_score, p.n_history ?? 0) ? <span className="ml-1 text-[10px] font-bold text-amber" title="High-confidence window">★</span> : null}
        <div className="text-[11px] text-dust">{p.channel ? names[p.channel] ?? `@${p.channel}` : "–"}</div>
      </td>
      <td className="num py-2 pr-3 text-xs text-bone/90">
        {fmtOffset(p.win_start_min)} – {fmtOffset(p.win_end_min)}
      </td>
      <td className="num py-2 pr-3 text-xs text-bone/90">peak {fmtOffset(r.ttp_min)}</td>
      <td className="py-2 pr-3 text-center">
        <Mark ok={r.correct} />
      </td>
      <td className="py-2 pr-3 text-center">
        <Mark ok={r.baseline_correct} />
      </td>
      <td className="hidden py-2 text-right text-[11px] text-dust sm:table-cell" title={`called ${fmtPkt(p.event_ts)} · logged ${fmtPkt(p.predicted_at)}`}>
        {fmtPkt(p.event_ts)}
      </td>
    </tr>
  );
}

function C2Row({ r, i }: { r: PaperResolvedItem; i: number }) {
  const p = r.p;
  return (
    <tr className="fade-up border-t border-rule" style={{ ["--d" as string]: `${200 + i * 40}ms` }}>
      <td className="py-2 pr-3">
        <Link href={`/t/${p.mint}`} className="link-u font-semibold text-bone hover:text-volt">
          {sym(p.symbol, p.mint)}
        </Link>
        {c2HighConfidence(p.prob) ? <span className="ml-1 text-[10px] font-bold text-amber" title="High-confidence: likely to hold">★</span> : null}
        <div className="text-[11px] text-dust">graduation</div>
      </td>
      <td className="num py-2 pr-3 text-xs text-bone/90">
        {pct(p.prob)} · {p.bucket ? HOLD_LABEL[p.bucket] : "–"}
      </td>
      <td className="num py-2 pr-3 text-xs text-bone/90">
        {r.label ? "held" : "dumped"} {r.ret_1h != null ? `(${r.ret_1h > 0 ? "+" : ""}${(r.ret_1h * 100).toFixed(0)}%)` : ""}
      </td>
      <td className="py-2 pr-3 text-center">
        <Mark ok={r.correct} />
      </td>
      <td className="py-2 pr-3 text-center">
        <Mark ok={r.baseline_correct} />
      </td>
      <td className="hidden py-2 text-right text-[11px] text-dust sm:table-cell" title={`graduated ${fmtPkt(p.event_ts)} · logged ${fmtPkt(p.predicted_at)}`}>
        {fmtPkt(p.event_ts)}
      </td>
    </tr>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label="Recent predictions (scrolls sideways)">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th
                key={h}
                className={`label pb-2 pr-3 text-[10px] ${i >= 3 && i <= 4 ? "text-center" : i === 5 ? "hidden text-right sm:table-cell" : "text-left"}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export default async function TrackPage() {
  const d = await getPaperData();
  const k3 = k3Score(d.k3);
  const c2 = c2Score(d.c2);

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6 sm:py-12">
      <section className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="label fade-up flex items-center gap-2 text-volt">
              <span className="live-dot inline-block h-1.5 w-1.5 bg-volt" /> Live forward test
            </div>
            <KineticTitle className="display mt-3 text-[clamp(3.4rem,11vw,8rem)]" lines={[{ text: "Track" }, { text: "record.", className: "text-volt" }]} />
            <p className="fade-up mt-4 max-w-2xl text-sm text-dust sm:text-base" style={{ ["--d" as string]: "350ms" }}>
              Every new KOL call and pump.fun graduation gets a prediction the moment it appears, before the outcome exists. It is scored later from
              CoinGecko candles. Rows are append-only.{" "}
              <Link href="/docs#forward" className="link-u text-bone hover:text-volt">
                Method
              </Link>
            </p>
            {d.startedAt ? <p className="label fade-up mt-3" style={{ ["--d" as string]: "450ms" }}>Running since {fmtPkt(d.startedAt)}</p> : null}
            <GapNote gaps={d.gaps} />
          </div>
          <CgBadge />
        </div>
        {!d.ok ? <p className="mt-4 text-sm text-amber">Track record is unavailable right now. Try again in a minute.</p> : null}
      </section>

      <section className="panel fade-up p-5 sm:p-7" style={{ ["--d" as string]: "300ms" }}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="display text-4xl">
            Caller <span className="serif text-tide">timing</span> <span className="label align-middle">K3</span>
          </h2>
          <span className="text-xs text-dust">Did the 24 h peak land inside the caller&apos;s window?</span>
        </div>
        {k3.n > 0 ? (
          <div className="mt-5 grid grid-cols-2 border border-rule sm:grid-cols-4 [&>*:nth-child(3)]:border-l-0 sm:[&>*:nth-child(3)]:border-l [&>*:nth-child(n+3)]:border-t sm:[&>*:nth-child(n+3)]:border-t-0">
            <Stat label="Caller window" value={pct(k3.hit)} n={k3.hit != null ? { value: k3.hit * 100, suffix: "%" } : undefined} sub="peak inside" accent />
            <Stat label="Baseline" value={pct(k3.baseHit)} sub="all-KOL window, same width" />
            <Stat label="Lift" value={k3.lift != null ? `${k3.lift.toFixed(2)}×` : "–"} />
            <Stat label="Resolved" value={String(k3.n)} n={{ value: k3.n }} sub="calls by KOLs with ≥ 10 past calls" />
          </div>
        ) : (
          <Pending row={d.k3} horizon="24 h" />
        )}
        <HcPanel
          title="calls where the model's own window score is ≥ 62%"
          n={d.hc?.k3.n ?? 0}
          main={d.hc?.k3.hit != null ? `${pct(d.hc.k3.hit)} peak inside` : null}
          sub={d.hc?.k3.baseHit != null ? `vs ${pct(d.hc.k3.baseHit)} baseline${d.hc.k3.lift != null ? ` · ${d.hc.k3.lift.toFixed(2)}×` : ""}` : null}
        />
        <Footnote row={d.k3} scored={k3.n} />
        {d.recentK3.length ? (
          <Table head={["Token / caller", "Window", "Actual", "Wump", "Base", "Called"]}>
            {d.recentK3.map((r, i) => (
              <K3Row key={r.p.id} r={r} names={d.kolNames} i={i} />
            ))}
          </Table>
        ) : null}
      </section>

      <section className="panel fade-up p-5 sm:p-7" style={{ ["--d" as string]: "400ms" }}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="display text-4xl">
            Hold <span className="serif text-volt">odds</span> <span className="label align-middle">C2</span>
          </h2>
          <span className="text-xs text-dust">Was the price 1 h after graduation above the graduation price?</span>
        </div>
        {c2.n > 0 ? (
          <div className="mt-5 grid grid-cols-2 border border-rule sm:grid-cols-4 [&>*:nth-child(3)]:border-l-0 sm:[&>*:nth-child(3)]:border-l [&>*:nth-child(n+3)]:border-t sm:[&>*:nth-child(n+3)]:border-t-0">
            <Stat
              label="Brier skill"
              value={c2.bss != null ? `${c2.bss >= 0 ? "+" : ""}${(c2.bss * 100).toFixed(1)}%` : "–"}
              sub="vs base-rate guess"
              accent
            />
            <Stat label="Accuracy" value={pct(c2.acc)} sub={`baseline ${pct(c2.baseAcc)}`} />
            <Stat label="Held" value={pct(c2.heldRate)} sub="of resolved graduates" />
            <Stat label="Resolved" value={String(c2.n)} n={{ value: c2.n }} sub="pump.fun graduations" />
          </div>
        ) : (
          <Pending row={d.c2} horizon="1 h" />
        )}
        <HcPanel
          title="graduates with hold odds ≥ 50%"
          n={d.hc?.c2.n ?? 0}
          main={d.hc?.c2.precision != null ? `${pct(d.hc.c2.precision)} held` : null}
          sub={d.hc?.c2.heldAll != null ? `vs ${pct(d.hc.c2.heldAll)} of all graduates` : null}
        />
        <Footnote row={d.c2} scored={c2.n} />
        {d.recentC2.length ? (
          <Table head={["Token", "Odds", "Actual", "Wump", "Base", "Graduated"]}>
            {d.recentC2.map((r, i) => (
              <C2Row key={r.p.id} r={r} i={i} />
            ))}
          </Table>
        ) : null}
      </section>

      <p className="pt-2 text-center text-[11px] text-dust">
        ★ = high-confidence (pre-registered rule; live score shown once n ≥ {HC_MIN_N}) · Wump = the model&apos;s call · Base = naive baseline (K3: all-KOL window of the same width · C2: always the base rate,{" "}
        {d.recentC2[0]?.p.base_rate != null ? pct(d.recentC2[0].p.base_rate) : "27%"}). Not financial advice.
      </p>
    </div>
  );
}
