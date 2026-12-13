import { HOLD_LABEL } from "./crowd.ts";
import { fmtWindow } from "./format.ts";
import type { CrowdHold, KolSummary } from "./types.ts";

export interface VerdictInput {
  kols: KolSummary;
  crowd: CrowdHold;
}

/** Claims allowed by the pre-registered results only: KOL timing (K3) and hold odds bucket (C2). */
export function buildVerdict(input: VerdictInput): {
  verdict: string;
  parts: { kol: string | null; crowd: string | null };
} {
  const { kols, crowd } = input;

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

  const pieces = [kolPart, crowdPart].filter((x): x is string => Boolean(x));
  return {
    verdict: pieces.length ? pieces.join(" · ") : "No tracked callers or pump.fun graduation data yet",
    parts: { kol: kolPart, crowd: crowdPart },
  };
}
