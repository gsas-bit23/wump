// Real data for the motion landing page: pooled K3 peak-time histogram (the dial's dot cloud + 50% window)
// and live forward-test counts. Every number shown on the landing comes from here or src/data/method-results.json.
import { supaSelect } from "./db.ts";
import { pooledWindow, toPooledCounts } from "./kol-timing.ts";
import { logBinCounts } from "./dial.ts";

export interface LandingDial {
  /** log-binned peak counts (DIAL_BINS bins over the 0..24 h log dial) */
  bins: number[];
  nCalls: number;
  nKols: number | null;
  window: { startMin: number; endMin: number } | null;
  /** share of all resolved calls whose peak fell inside `window` */
  windowShare: number | null;
  /** share of calls whose 24 h peak came in the first minute (the call candle itself) */
  firstMinuteShare: number | null;
  asOf: string | null;
}

export interface LandingLive {
  startedAt: string | null;
  logged: number;
  resolved: number;
  pending: number;
}

export const DIAL_BINS = 72;

export async function getLandingDial(): Promise<LandingDial | null> {
  const rows = await supaSelect<{ v: { counts?: number[]; nCalls?: number; nKols?: number; asOf?: string }; updated_at: string }>(
    "wump_kv?k=eq.kol_pooled_ttp_hist&select=v,updated_at&limit=1",
    600,
  ).catch(() => []);
  const v = rows[0]?.v;
  const counts = toPooledCounts(v?.counts);
  if (!v?.counts || !counts) return null;
  const total = counts.reduce((a, b) => a + b, 0);
  const win = pooledWindow(counts);
  let inWin = 0;
  if (win) for (let m = 0; m < counts.length; m++) if (m >= win.startMin && m <= win.endMin) inWin += counts[m];
  return {
    bins: logBinCounts(v.counts, DIAL_BINS),
    nCalls: Math.round(total),
    nKols: typeof v.nKols === "number" ? v.nKols : null,
    window: win,
    windowShare: win && total > 0 ? inWin / total : null,
    firstMinuteShare: total > 0 ? counts[0] / total : null,
    asOf: v.asOf ?? rows[0]?.updated_at ?? null,
  };
}

export async function getLandingLive(): Promise<LandingLive | null> {
  try {
    const [summary, state] = await Promise.all([
      supaSelect<{ kind: string; n_predictions: number; n_resolved: number; n_pending: number }>(
        "wump_paper_summary?select=kind,n_predictions,n_resolved,n_pending",
        60,
      ),
      supaSelect<{ v: { started_at?: string } }>("wump_kv?k=eq.paper_state&select=v", 300),
    ]);
    if (!summary.length) return null;
    const sum = (k: "n_predictions" | "n_resolved" | "n_pending") => summary.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    return { startedAt: state[0]?.v?.started_at ?? null, logged: sum("n_predictions"), resolved: sum("n_resolved"), pending: sum("n_pending") };
  } catch {
    return null;
  }
}
