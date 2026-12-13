import { HOLD_LABEL } from "./crowd.ts";
import { fmtWindow } from "./format.ts";
import type { CrowdHold, HolderHistory, KolSummary } from "./types.ts";

export interface VerdictInput {
  kols: KolSummary;
  crowd: CrowdHold;
  history: HolderHistory;
}

/** Claims allowed by the pre-registered results only: KOL timing (K3), hold odds bucket (C2), descriptive holder fact. */
export function buildVerdict(input: VerdictInput): {
  verdict: string;
  parts: { kol: string | null; crowd: string | null; whale: string | null };
} {
  const { kols, crowd, history } = input;

  let kolPart: string | null = null;
  const h = kols.headline;
  if (h) {
    const win = fmtWindow(h.windowStartMin, h.windowEndMin);
    kolPart =
      h.source === "kol"
        ? `${h.displayName}'s past calls usually peaked ${win} after posting`
        : `Calls like ${h.displayName}'s usually peaked ${win} after posting`;
  }

  let crowdPart: string | null = null;
  if (crowd.status === "ok" && crowd.bucket) {
    crowdPart = `Hold odds at graduation: ${HOLD_LABEL[crowd.bucket]}`;
  }

  let whalePart: string | null = null;
  if (history.profiled > 0) {
    whalePart = `${history.underwaterCount} of ${history.profiled} top holders underwater`;
  }

  const pieces = [kolPart, crowdPart, whalePart].filter((x): x is string => Boolean(x));
  return {
    verdict: pieces.length ? pieces.join(" · ") : "No tracked callers, graduation data or holder cost basis yet",
    parts: { kol: kolPart, crowd: crowdPart, whale: whalePart },
  };
}
