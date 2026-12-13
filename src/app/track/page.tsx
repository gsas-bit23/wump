import type { Metadata } from "next";
import Link from "next/link";
import CgBadge from "@/components/CgBadge";
import { HOLD_LABEL } from "@/lib/crowd";
import { c2HighConfidence, k3HighConfidenceFromScore } from "@/lib/selective";
import {
  c2Score,
  HC_MIN_N,
  fmtAgo,
  fmtOffset,
  fmtPkt,
  getPaperData,
  k3Score,
  type PaperResolvedItem,
  type PaperSummaryRow,
} from "@/lib/paper";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Track record — live forward test · wump",
  description: "Every Wump prediction is logged before the outcome exists and scored later. Live hit rates vs baselines.",
};

const pct = (v: number | null | undefined, d = 0) => (v == null ? "–" : `${(v * 100).toFixed(d)}%`);
const short = (m: string) => `${m.slice(0, 4)}…${m.slice(-4)}`;
const sym = (symbol: string | null, mint: string) => (symbol ? `$${symbol.replace(/^\$+/, "")}` : short(mint));

function Mark({ ok }: { ok: boolean | null }) {
  if (ok == null) return <span className="text-mute">–</span>;
  return ok ? (
    <span className="font-bold text-lime" aria-label="right">✓</span>
  ) : (
    <span className="font-bold text-pink" aria-label="wrong">✗</span>
  );
}

function Pending({ row, horizon }: { row: PaperSummaryRow | null; horizon: string }) {
  const n = row?.n_pending ?? 0;
  if (!row) return <p className="mt-3 text-sm text-mute">Collecting — waiting for the first event.</p>;
  return (
    <p className="mt-3 text-sm text-mute">
      Collecting — <strong className="text-fg">{n}</strong> prediction{n === 1 ? "" : "s"} pending
      {row.next_resolve_after ? (
        <>
          , first results <strong className="text-fg">{fmtPkt(row.next_resolve_after)}</strong> ({fmtAgo(row.next_resolve_after)})
        </>
      ) : null}
      . Each resolves {horizon} after the event.
    </p>
  );
}

function Stat({ label, value, sub, accent = false }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-panel2/60 p-3">
      <div className="text-[10px] font-bold uppercase tracking-wider text-mute">{label}</div>
      <div className={`num mt-1 text-2xl font-bold ${accent ? "text-lime" : "text-fg"}`}>{value}</div>
      {sub ? <div className="mt-0.5 text-[11px] text-mute">{sub}</div> : null}
    </div>
  );
}

function Footnote({ row, scored }: { row: PaperSummaryRow | null; scored: number }) {
  if (!row) return null;
  return (
    <div className="num mt-3 text-[11px] text-mute">
      {row.n_predictions} logged · {row.n_pending} pending · {row.n_resolved} resolved · {row.n_no_data} no data
      {scored > 0 && scored < 30 ? <span className="text-warn"> · early: n = {scored} is too small to read much into</span> : null}
    </div>
  );
}

function HcPanel({ title, n, main, sub }: { title: string; n: number; main: string | null; sub: string | null }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-sm">
      <span className="text-[10px] font-bold uppercase tracking-wider text-gold">★ High-confidence only</span>
      <span className="text-[11px] text-mute">{title}</span>
      {n >= HC_MIN_N && main ? (
        <>
          <span className="num font-bold text-fg">{main}</span>
          {sub ? <span className="num text-xs text-mute">{sub}</span> : null}
          <span className="num text-xs text-mute">n = {n}</span>
        </>
      ) : (
        <span className="num text-xs text-mute">collecting (n = {n})</span>
      )}
    </div>
  );
}

function K3Row({ r, names }: { r: PaperResolvedItem; names: Record<string, string> }) {
  const p = r.p;
  return (
    <tr className="border-t border-line/60">
      <td className="py-2 pr-3">
        <Link href={`/t/${p.mint}`} className="font-semibold text-fg hover:text-lime">
          {sym(p.symbol, p.mint)}
        </Link>
        {k3HighConfidenceFromScore(p.k3_score, p.n_history ?? 0) ? <span className="ml-1 text-[10px] font-bold text-gold" title="High-confidence window">★</span> : null}
        <div className="text-[11px] text-mute">{p.channel ? names[p.channel] ?? `@${p.channel}` : "–"}</div>
      </td>
      <td className="num py-2 pr-3 text-xs text-fg/90">
        {fmtOffset(p.win_start_min)} – {fmtOffset(p.win_end_min)}
      </td>
      <td className="num py-2 pr-3 text-xs text-fg/90">peak {fmtOffset(r.ttp_min)}</td>
      <td className="py-2 pr-3 text-center">
        <Mark ok={r.correct} />
      </td>
      <td className="py-2 pr-3 text-center">
        <Mark ok={r.baseline_correct} />
      </td>
      <td className="hidden py-2 text-right text-[11px] text-mute sm:table-cell" title={`called ${fmtPkt(p.event_ts)} · logged ${fmtPkt(p.predicted_at)}`}>
        {fmtPkt(p.event_ts)}
      </td>
    </tr>
  );
}

function C2Row({ r }: { r: PaperResolvedItem }) {
  const p = r.p;
  return (
    <tr className="border-t border-line/60">
      <td className="py-2 pr-3">
        <Link href={`/t/${p.mint}`} className="font-semibold text-fg hover:text-lime">
          {sym(p.symbol, p.mint)}
        </Link>
        {c2HighConfidence(p.prob) ? <span className="ml-1 text-[10px] font-bold text-gold" title="High-confidence: likely to hold">★</span> : null}
        <div className="text-[11px] text-mute">graduation</div>
      </td>
      <td className="num py-2 pr-3 text-xs text-fg/90">
        {pct(p.prob)} · {p.bucket ? HOLD_LABEL[p.bucket] : "–"}
      </td>
      <td className="num py-2 pr-3 text-xs text-fg/90">
        {r.label ? "held" : "dumped"} {r.ret_1h != null ? `(${r.ret_1h > 0 ? "+" : ""}${(r.ret_1h * 100).toFixed(0)}%)` : ""}
      </td>
      <td className="py-2 pr-3 text-center">
        <Mark ok={r.correct} />
      </td>
      <td className="py-2 pr-3 text-center">
        <Mark ok={r.baseline_correct} />
      </td>
      <td className="hidden py-2 text-right text-[11px] text-mute sm:table-cell" title={`graduated ${fmtPkt(p.event_ts)} · logged ${fmtPkt(p.predicted_at)}`}>
        {fmtPkt(p.event_ts)}
      </td>
    </tr>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th
                key={h}
                className={`pb-2 pr-3 text-[10px] font-bold uppercase tracking-wider text-mute ${i >= 3 && i <= 4 ? "text-center" : i === 5 ? "hidden text-right sm:table-cell" : "text-left"}`}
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
    <div className="mx-auto max-w-5xl space-y-5">
      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-lime">Live forward test</div>
            <h1 className="display mt-1 text-3xl text-fg sm:text-4xl">Track record</h1>
            <p className="mt-2 max-w-2xl text-sm text-mute">
              Every new KOL call and pump.fun graduation gets a prediction the moment it appears, before the outcome exists. It is scored later from
              CoinGecko candles. Rows are append-only.{" "}
              <Link href="/docs#forward" className="underline decoration-line underline-offset-2 hover:text-lime">
                Method
              </Link>
            </p>
            {d.startedAt ? <p className="num mt-1 text-[11px] text-mute">Running since {fmtPkt(d.startedAt)}</p> : null}
          </div>
          <CgBadge />
        </div>
        {!d.ok ? <p className="mt-4 text-sm text-warn">Track record is unavailable right now. Try again in a minute.</p> : null}
      </section>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="display text-2xl text-fg">Caller timing (K3)</h2>
          <span className="text-xs text-mute">Did the 24 h peak land inside the caller&apos;s window?</span>
        </div>
        {k3.n > 0 ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Caller window" value={pct(k3.hit)} sub="peak inside" accent />
            <Stat label="Baseline" value={pct(k3.baseHit)} sub="all-KOL window, same width" />
            <Stat label="Lift" value={k3.lift != null ? `${k3.lift.toFixed(2)}×` : "–"} />
            <Stat label="Resolved" value={String(k3.n)} sub="calls by KOLs with ≥ 10 past calls" />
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
            {d.recentK3.map((r) => (
              <K3Row key={r.p.id} r={r} names={d.kolNames} />
            ))}
          </Table>
        ) : null}
      </section>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="display text-2xl text-fg">Hold odds (C2)</h2>
          <span className="text-xs text-mute">Was the price 1 h after graduation above the graduation price?</span>
        </div>
        {c2.n > 0 ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat
              label="Brier skill"
              value={c2.bss != null ? `${c2.bss >= 0 ? "+" : ""}${(c2.bss * 100).toFixed(1)}%` : "–"}
              sub="vs base-rate guess"
              accent
            />
            <Stat label="Accuracy" value={pct(c2.acc)} sub={`baseline ${pct(c2.baseAcc)}`} />
            <Stat label="Held" value={pct(c2.heldRate)} sub="of resolved graduates" />
            <Stat label="Resolved" value={String(c2.n)} sub="pump.fun graduations" />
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
            {d.recentC2.map((r) => (
              <C2Row key={r.p.id} r={r} />
            ))}
          </Table>
        ) : null}
      </section>

      <p className="text-center text-[11px] text-mute">
        ★ = high-confidence (pre-registered rule; live score shown once n ≥ {HC_MIN_N}) · Wump = the model&apos;s call · Base = naive baseline (K3: all-KOL window of the same width · C2: always the base rate,{" "}
        {d.recentC2[0]?.p.base_rate != null ? pct(d.recentC2[0].p.base_rate) : "27%"}). Not financial advice.
      </p>
    </div>
  );
}
