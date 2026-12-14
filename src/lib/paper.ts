// Live forward test (paper trading) — read side for /track. Scoring helpers are pure; loaders use anon SELECT only.
import { supaSelect } from "./db.ts";
import { c2HighConfidence, k3HighConfidenceFromScore } from "./selective.ts";

export interface PaperSummaryRow {
  kind: "k3" | "c2";
  n_predictions: number;
  n_pending: number;
  n_resolved: number;
  n_no_data: number;
  n_scored: number;
  n_correct: number;
  n_baseline_correct: number;
  brier_model_sum: number | null;
  brier_base_sum: number | null;
  n_label_true: number;
  first_predicted_at: string | null;
  last_predicted_at: string | null;
  next_resolve_after: string | null;
  last_resolved_at: string | null;
}

export interface K3Score {
  n: number;
  hit: number | null;
  baseHit: number | null;
  lift: number | null;
}
export interface C2Score {
  n: number;
  brierModel: number | null;
  brierBase: number | null;
  bss: number | null; // 1 - Brier(model) / Brier(base rate)
  acc: number | null;
  baseAcc: number | null;
  heldRate: number | null;
}

export function k3Score(r: PaperSummaryRow | null | undefined): K3Score {
  const n = r?.n_scored ?? 0;
  if (!r || n === 0) return { n: 0, hit: null, baseHit: null, lift: null };
  const hit = r.n_correct / n;
  const baseHit = r.n_baseline_correct / n;
  return { n, hit, baseHit, lift: baseHit > 0 ? hit / baseHit : null };
}

export function c2Score(r: PaperSummaryRow | null | undefined): C2Score {
  const n = r?.n_scored ?? 0;
  if (!r || n === 0) return { n: 0, brierModel: null, brierBase: null, bss: null, acc: null, baseAcc: null, heldRate: null };
  const bm = r.brier_model_sum != null ? Number(r.brier_model_sum) / n : null;
  const bb = r.brier_base_sum != null ? Number(r.brier_base_sum) / n : null;
  return {
    n,
    brierModel: bm,
    brierBase: bb,
    bss: bm != null && bb != null && bb > 0 ? 1 - bm / bb : null,
    acc: r.n_correct / n,
    baseAcc: r.n_baseline_correct / n,
    heldRate: r.n_label_true / n,
  };
}

/** Minimal resolved row for the high-confidence (pre-registered selective rule) scores. */
export interface HcRow {
  correct: boolean | null;
  baseline_correct: boolean | null;
  label: boolean | null;
  p: { kind: "k3" | "c2"; k3_source: string | null; n_history: number | null; prob: number | null; k3_score: number | null };
}

export const HC_MIN_N = 30;

export interface HcScore {
  k3: { n: number; hit: number | null; baseHit: number | null; lift: number | null };
  c2: { n: number; precision: number | null; heldAll: number | null; nAll: number };
}

/** Applies the frozen selective rules (src/lib/selective.ts) to stored prediction features. */
export function hcScore(rows: HcRow[]): HcScore {
  let kn = 0, kh = 0, kb = 0, cn = 0, ch = 0, an = 0, ah = 0;
  for (const r of rows) {
    if (r.p.kind === "k3") {
      if (r.p.k3_source !== "kol" || !k3HighConfidenceFromScore(r.p.k3_score, r.p.n_history ?? 0)) continue;
      kn++;
      if (r.correct) kh++;
      if (r.baseline_correct) kb++;
    } else {
      an++;
      if (r.label) ah++;
      if (!c2HighConfidence(r.p.prob)) continue;
      cn++;
      if (r.label) ch++;
    }
  }
  return {
    k3: { n: kn, hit: kn ? kh / kn : null, baseHit: kn ? kb / kn : null, lift: kn && kb ? kh / kb : null },
    c2: { n: cn, precision: cn ? ch / cn : null, heldAll: an ? ah / an : null, nAll: an },
  };
}

export async function getHcRows(): Promise<HcRow[]> {
  const out: HcRow[] = [];
  const cols = "correct,baseline_correct,label,p:wump_paper_predictions!inner(kind,k3_source,n_history,prob,k3_score:features->k3_score)";
  for (let off = 0; off < 20000; off += 1000) {
    const rows = await supaSelect<HcRow>(`wump_paper_resolutions?select=${cols}&status=eq.ok&order=prediction_id.asc&offset=${off}&limit=1000`);
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

export interface PaperResolvedItem {
  resolved_at: string;
  status: string;
  correct: boolean | null;
  baseline_correct: boolean | null;
  label: boolean | null;
  ttp_min: number | null;
  ret_1h: number | null;
  p: {
    id: number;
    kind: "k3" | "c2";
    mint: string;
    symbol: string | null;
    channel: string | null;
    event_ts: string;
    predicted_at: string;
    win_start_min: number | null;
    win_end_min: number | null;
    base_start_min: number | null;
    base_end_min: number | null;
    prob: number | null;
    bucket: "low" | "medium" | "high" | null;
    base_rate: number | null;
    k3_source?: string | null;
    n_history?: number | null;
    k3_score?: number | null;
  };
}

/** A logger outage recorded by the worker in wump_kv['paper_state'].v.gaps (events in it were skipped, never backfilled). */
export interface PaperGap {
  from: string;
  to: string | null; // null = still offline
  reason: string | null;
}

/** Validates the raw paper_state.gaps array; drops malformed entries; oldest first. */
export function parseGaps(raw: unknown): PaperGap[] {
  if (!Array.isArray(raw)) return [];
  const ok = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
  return raw
    .filter((g): g is Record<string, unknown> => !!g && typeof g === "object" && ok((g as Record<string, unknown>).from))
    .map((g) => ({
      from: g.from as string,
      to: ok(g.to) ? g.to : null,
      reason: typeof g.reason === "string" ? g.reason : null,
    }))
    .sort((a, b) => Date.parse(a.from) - Date.parse(b.from));
}

/** Short public cause for a gap: the stored reason is an internal note. */
export function gapCause(reason: string | null): string | null {
  if (!reason) return null;
  return /box|restart|replac|reboot|server/i.test(reason) ? "server restart" : null;
}

const PKT_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Karachi",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "Dec 13, 17:31 – Dec 14, 09:12 PKT" or "since Dec 13, 17:31 PKT" for an open gap. */
export function fmtGapRange(g: PaperGap): string {
  const f = (iso: string) => PKT_PARTS.format(new Date(iso));
  return g.to ? `${f(g.from)} – ${f(g.to)} PKT` : `since ${f(g.from)} PKT`;
}

export interface PaperData {
  ok: boolean;
  startedAt: string | null;
  gaps: PaperGap[];
  k3: PaperSummaryRow | null;
  c2: PaperSummaryRow | null;
  recentK3: PaperResolvedItem[];
  recentC2: PaperResolvedItem[];
  kolNames: Record<string, string>;
  hc: HcScore | null;
}

const RES_COLS =
  "resolved_at,status,correct,baseline_correct,label,ttp_min,ret_1h," +
  "p:wump_paper_predictions!inner(id,kind,mint,symbol,channel,event_ts,predicted_at,win_start_min,win_end_min,base_start_min,base_end_min,prob,bucket,base_rate,k3_source,n_history,k3_score:features->k3_score)";

export async function getPaperData(limit = 12): Promise<PaperData> {
  try {
    const [summary, state, recentK3, recentC2, hcRows] = await Promise.all([
      supaSelect<PaperSummaryRow>("wump_paper_summary?select=*"),
      supaSelect<{ v: { started_at?: string; gaps?: unknown } }>("wump_kv?k=eq.paper_state&select=v"),
      supaSelect<PaperResolvedItem>(
        `wump_paper_resolutions?select=${RES_COLS}&status=eq.ok&p.kind=eq.k3&p.k3_source=eq.kol&order=resolved_at.desc,prediction_id.desc&limit=${limit}`,
      ),
      supaSelect<PaperResolvedItem>(
        `wump_paper_resolutions?select=${RES_COLS}&status=eq.ok&p.kind=eq.c2&order=resolved_at.desc,prediction_id.desc&limit=${limit}`,
      ),
      getHcRows().catch(() => null),
    ]);
    const channels = [...new Set(recentK3.map((r) => r.p.channel).filter(Boolean))] as string[];
    const kolNames: Record<string, string> = {};
    if (channels.length) {
      const profs = await supaSelect<{ channel: string; x_display_name: string | null; tg_title: string | null }>(
        `kols?channel=in.(${channels.map(encodeURIComponent).join(",")})&select=channel,x_display_name,tg_title`,
      ).catch(() => []);
      for (const p of profs) kolNames[p.channel] = p.x_display_name || p.tg_title || `@${p.channel}`;
    }
    return {
      ok: true,
      startedAt: state[0]?.v?.started_at ?? null,
      gaps: parseGaps(state[0]?.v?.gaps),
      k3: summary.find((s) => s.kind === "k3") ?? null,
      c2: summary.find((s) => s.kind === "c2") ?? null,
      recentK3,
      recentC2,
      kolNames,
      hc: hcRows ? hcScore(hcRows) : null,
    };
  } catch {
    return { ok: false, startedAt: null, gaps: [], k3: null, c2: null, recentK3: [], recentC2: [], kolNames: {}, hc: null };
  }
}

/** "+5m", "+2h43m", "+24h" (minutes after the call). */
export function fmtOffset(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return "–";
  const m = Math.max(0, Math.round(Math.min(1440, min)));
  if (m < 60) return `+${m}m`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `+${h}h${String(r).padStart(2, "0")}m` : `+${h}h`;
}

/** Dec 13, 14:20 PKT */
export function fmtPkt(iso: string | null | undefined): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "–";
  return PKT_PARTS.format(d) + " PKT";
}

export function fmtAgo(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return "–";
  const s = Math.round((nowMs - Date.parse(iso)) / 1000);
  if (!Number.isFinite(s)) return "–";
  const a = Math.abs(s);
  const v = a < 3600 ? `${Math.max(1, Math.round(a / 60))}m` : a < 86400 ? `${Math.round(a / 3600)}h` : `${Math.round(a / 86400)}d`;
  return s >= 0 ? `${v} ago` : `in ${v}`;
}
