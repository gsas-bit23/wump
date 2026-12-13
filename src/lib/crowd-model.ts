// Crowd "held 1h after graduation" probability (research model C2; passed pre-registered TEST + CONFIRM).
// Pure functions, no I/O. Port target: /workspace/wump/src/lib/crowd-model.ts (+ crowd-model.json next to it).
//
// Inputs are all known AT graduation:
//  - POD row: ttg_s, p0 (USD price at graduation), mayhem, graduated_at
//  - on-chain: transfers of the mint into/out of the pump.fun bonding curve with blockTime < graduated_at and
//    raw amount >= 1e12 (0.1% of the 1e9 supply at 6 decimals), plus the creator (fee payer of the mint's first tx)
//    and the creation slot.
import model from "./crowd-model.json" with { type: "json" };

export interface CurveTransferRow {
  sig: string;
  slot: number;
  owner: string; // token-account owner that is NOT the bonding curve
  deltaUi: number; // signed change of that owner's token balance in this tx (ui units)
}

export interface GraduationInputs {
  ttgS: number | null;
  p0Usd: number;
  mayhem: boolean | null;
  graduatedAtSec: number;
  creator: string;
  createSlot: number;
  curveTransfers: CurveTransferRow[]; // dedupe by (sig, owner) before calling
}

export type CrowdFeatures = Record<string, number | null>;

const SUPPLY = 1e9;

export function crowdFeatures(g: GraduationInputs): CrowdFeatures {
  const d = new Date(g.graduatedAtSec * 1000);
  const hr = d.getUTCHours() + d.getUTCMinutes() / 60;
  const net = new Map<string, number>();
  const sigs = new Set<string>();
  let sniper = 0, bundle = 0;
  for (const t of g.curveTransfers) {
    sigs.add(t.sig);
    net.set(t.owner, (net.get(t.owner) ?? 0) + t.deltaUi);
    if (t.owner !== g.creator) {
      if (t.slot === g.createSlot) bundle += t.deltaUi;
      else if (t.slot > g.createSlot && t.slot <= g.createSlot + 3) sniper += t.deltaUi;
    }
  }
  const pos = [...net.values()].filter((x) => x > 0).sort((a, b) => b - a);
  return {
    lttg: g.ttgS != null ? Math.log1p(Math.max(0, g.ttgS)) : null,
    lmcap: Math.log(g.p0Usd * SUPPLY),
    mayhem: g.mayhem ? 1 : 0,
    hsin: Math.sin((2 * Math.PI * hr) / 24),
    hcos: Math.cos((2 * Math.PI * hr) / 24),
    nLargeBuyers: pos.filter((x) => x >= 1e6).length,
    top10Share: (pos.slice(0, 10).reduce((s, x) => s + x, 0) / SUPPLY) * 100,
    creatorShare: ((net.get(g.creator) ?? 0) / SUPPLY) * 100,
    sniperShare: (sniper / SUPPLY) * 100,
    bundleShare: (bundle / SUPPLY) * 100,
    logLargeTx: Math.log1p(sigs.size),
  };
}

interface Term { feature: string; kind: "z" | "missing"; median?: number; mean?: number; sd?: number; beta: number }

/** P(price 1h after graduation > graduation price). */
export function crowdHeldProbability(f: CrowdFeatures): number {
  let z = (model as { intercept: number }).intercept;
  for (const t of (model as { terms: Term[] }).terms) {
    const v = f[t.feature];
    const miss = v == null || !Number.isFinite(v);
    if (t.kind === "missing") z += t.beta * (miss ? 1 : 0);
    else z += t.beta * (((miss ? t.median! : (v as number)) - t.mean!) / t.sd!);
  }
  return 1 / (1 + Math.exp(-z));
}

export const CROWD_BASE_RATE: number = (model as { baseRate: number }).baseRate;

/** Minimal shape of a Helius getTransactionsForAddress full tx (json encoding) needed here. */
export interface RawTxLite {
  slot: number;
  transaction: { signatures: string[] };
  meta: {
    preTokenBalances?: { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string; decimals: number } }[];
    postTokenBalances?: { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string; decimals: number } }[];
  };
}

/**
 * Build CurveTransferRow[] from the union of the two Helius queries on the bonding curve
 * (tokenTransfer {mint, direction:"out"|"in", amount:{gte:1e12}}, blockTime < graduated_at). Dedupes by signature.
 */
export function curveRowsFromTxs(txs: RawTxLite[], mint: string, curve: string): CurveTransferRow[] {
  const seen = new Set<string>();
  const out: CurveTransferRow[] = [];
  for (const tx of txs) {
    const sig = tx.transaction.signatures[0];
    if (seen.has(sig)) continue;
    seen.add(sig);
    const acc = new Map<number, { owner: string | null; pre: number; post: number; dec: number }>();
    for (const b of tx.meta.preTokenBalances ?? []) if (b.mint === mint) acc.set(b.accountIndex, { owner: b.owner ?? null, pre: Number(b.uiTokenAmount.amount), post: 0, dec: b.uiTokenAmount.decimals });
    for (const b of tx.meta.postTokenBalances ?? []) {
      if (b.mint !== mint) continue;
      const r = acc.get(b.accountIndex);
      if (r) { r.post = Number(b.uiTokenAmount.amount); if (!r.owner && b.owner) r.owner = b.owner; }
      else acc.set(b.accountIndex, { owner: b.owner ?? null, pre: 0, post: Number(b.uiTokenAmount.amount), dec: b.uiTokenAmount.decimals });
    }
    const byOwner = new Map<string, number>();
    for (const r of acc.values()) {
      if (!r.owner || r.owner === curve) continue;
      byOwner.set(r.owner, (byOwner.get(r.owner) ?? 0) + (r.post - r.pre) / 10 ** r.dec);
    }
    for (const [owner, deltaUi] of byOwner) out.push({ sig, slot: tx.slot, owner, deltaUi });
  }
  return out;
}
