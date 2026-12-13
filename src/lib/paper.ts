// Live forward test (paper trading) — read side for /track. Scoring helpers are pure; loaders use anon SELECT only.
import { supaSelect } from "./db.ts";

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
  };
}

export interface PaperData {
  ok: boolean;
  startedAt: string | null;
  k3: PaperSummaryRow | null;
  c2: PaperSummaryRow | null;
  recentK3: PaperResolvedItem[];
  recentC2: PaperResolvedItem[];
  kolNames: Record<string, string>;
}

const RES_COLS =
  "resolved_at,status,correct,baseline_correct,label,ttp_min,ret_1h," +
  "p:wump_paper_predictions!inner(id,kind,mint,symbol,channel,event_ts,predicted_at,win_start_min,win_end_min,base_start_min,base_end_min,prob,bucket,base_rate,k3_source)";

export async function getPaperData(limit = 12): Promise<PaperData> {
  try {
    const [summary, state, recentK3, recentC2] = await Promise.all([
      supaSelect<PaperSummaryRow>("wump_paper_summary?select=*"),
      supaSelect<{ v: { started_at?: string } }>("wump_kv?k=eq.paper_state&select=v"),
      supaSelect<PaperResolvedItem>(
        `wump_paper_resolutions?select=${RES_COLS}&status=eq.ok&p.kind=eq.k3&p.k3_source=eq.kol&order=resolved_at.desc,prediction_id.desc&limit=${limit}`,
      ),
      supaSelect<PaperResolvedItem>(
        `wump_paper_resolutions?select=${RES_COLS}&status=eq.ok&p.kind=eq.c2&order=resolved_at.desc,prediction_id.desc&limit=${limit}`,
      ),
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
      k3: summary.find((s) => s.kind === "k3") ?? null,
      c2: summary.find((s) => s.kind === "c2") ?? null,
      recentK3,
      recentC2,
      kolNames,
    };
  } catch {
    return { ok: false, startedAt: null, k3: null, c2: null, recentK3: [], recentC2: [], kolNames: {} };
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
  return (
    new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Karachi", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(d) +
    " PKT"
  );
}

export function fmtAgo(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return "–";
  const s = Math.round((nowMs - Date.parse(iso)) / 1000);
  if (!Number.isFinite(s)) return "–";
  const a = Math.abs(s);
  const v = a < 3600 ? `${Math.max(1, Math.round(a / 60))}m` : a < 86400 ? `${Math.round(a / 3600)}h` : `${Math.round(a / 86400)}d`;
  return s >= 0 ? `${v} ago` : `in ${v}`;
}
