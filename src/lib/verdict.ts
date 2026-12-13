import { fmtDurMin, fmtMult, fmtPct, fmtSupplyPct } from "./format.ts";
import type { CrowdOdds, KolSummary, SellWall } from "./types.ts";

export interface VerdictInput {
  nextWall: SellWall | null;
  inSellZoneSupplyPct: number;
  analyzedWhales: number;
  kols: KolSummary;
  crowd: CrowdOdds;
}

export function buildVerdict(input: VerdictInput): {
  verdict: string;
  parts: { whale: string | null; kol: string | null; crowd: string | null };
} {
  const { nextWall, inSellZoneSupplyPct, analyzedWhales, kols, crowd } = input;

  let whalePart: string | null = null;
  if (analyzedWhales === 0 || !nextWall) {
    whalePart = "No whale entry cost-basis data";
  } else if (nextWall.inSellZone) {
    whalePart = `${fmtSupplyPct(inSellZoneSupplyPct)} supply already in whale sell zone`;
  } else if (inSellZoneSupplyPct >= 5 && inSellZoneSupplyPct > nextWall.supplyPct * 1.5) {
    whalePart = `${fmtSupplyPct(inSellZoneSupplyPct)} supply already in sell zone · next wall at ${fmtPct(nextWall.pctFromCurrent, 0)}`;
  } else {
    const sizeLabel = nextWall.supplyPct >= 8 ? "Big whale wall" : "Whale wall";
    whalePart = `${sizeLabel} at ${fmtPct(nextWall.pctFromCurrent, 0)} (${fmtSupplyPct(nextWall.supplyPct)} supply, ~${fmtMult(nextWall.weightedHabitMult)} habit)`;
  }

  let kolPart: string | null = null;
  if (kols.recent7dCalls > 0 && kols.headlineMin != null) {
    const peakStr = kols.headlinePeakRet != null && kols.headlinePeakRet > 0
      ? ` around ${fmtPct(kols.headlinePeakRet, 0)}`
      : "";
    kolPart = `KOLs usually dump in ${fmtDurMin(kols.headlineMin)}${peakStr}`;
  } else if (kols.totalCallsAllTime > 0 && kols.headlineMin != null) {
    kolPart = `${kols.uniqueKolsAllTime} past KOL call${kols.uniqueKolsAllTime > 1 ? "s" : ""} (typical peak ${fmtDurMin(kols.headlineMin)})`;
  }

  let crowdPart: string | null = null;
  if (crowd.applicable && crowd.n > 0) {
    crowdPart = `${Math.round(crowd.heldPct * 100)}% of similar grads held`;
  }

  const pieces = [whalePart, kolPart, crowdPart].filter((x): x is string => Boolean(x));
  return {
    verdict: pieces.join(" · "),
    parts: { whale: whalePart, kol: kolPart, crowd: crowdPart },
  };
}
