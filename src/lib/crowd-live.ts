// Crowd C2 at request time: POD row (SELECT) + Helius getTransactionsForAddress, cached per mint forever.
// ~69 Helius credits once per graduate on average; 0 CoinGecko credits.
import { c2Eligibility, crowdHold, CROWD_MODEL_VERSION, holdBucket, type PodGradRow } from "./crowd.ts";
import {
  crowdFeatures,
  crowdHeldProbability,
  curveRowsFromTxs,
  type CrowdFeatures,
  type RawTxLite,
} from "./crowd-model.ts";
import { supaSelect, wumpIngest } from "./db.ts";
import { getAllTransactionsForAddress, getTransactionsForAddress } from "./helius.ts";
import type { CrowdHold } from "./types.ts";

interface CachedRow {
  prob: number;
  graduated_at: string;
  model_version: string;
}

interface FirstTx {
  slot: number;
  transaction: { message: { accountKeys: (string | { pubkey: string })[] } };
}

export async function getCrowdHold(
  mint: string,
  pod: PodGradRow | null,
  heliusCounts: Record<string, number>,
): Promise<CrowdHold> {
  const elig = c2Eligibility(pod);
  if (!elig.ok) return crowdHold({ status: elig.status, reason: elig.reason });
  const p = pod as PodGradRow;
  const graduatedAt = p.graduated_at as string;

  const cached = await supaSelect<CachedRow>(
    `wump_crowd_features?mint=eq.${encodeURIComponent(mint)}&select=prob,graduated_at,model_version&limit=1`,
  ).catch(() => []);
  if (cached[0] && cached[0].model_version === CROWD_MODEL_VERSION) {
    return crowdHold({ status: "ok", prob: Number(cached[0].prob), graduatedAt, cached: true });
  }

  // local counter so the stored credit estimate covers only this computation (merged into heliusCounts at the end)
  const hc: Record<string, number> = {};
  try {
    return await computeAndCache(mint, p, graduatedAt, hc);
  } finally {
    for (const [k, v] of Object.entries(hc)) heliusCounts[k] = (heliusCounts[k] ?? 0) + v;
  }
}

export interface C2Inputs {
  creator: string;
  createSlot: number;
  nCurveTxs: number;
  features: CrowdFeatures;
}

/** Fetch on-chain inputs (Helius) and compute C2 features exactly as in research (port/verify-crowd-features.mjs). */
export async function computeC2Features(
  mint: string,
  p: PodGradRow,
  heliusCounts: Record<string, number>,
): Promise<C2Inputs | null> {
  const gradSec = Math.floor(Date.parse(p.graduated_at as string) / 1000);
  const curve = p.curve as string;

  // 1) creator + creation slot: first successful tx of the mint
  const first = await getTransactionsForAddress<FirstTx>(
    mint,
    { limit: 1, sortOrder: "asc", filters: { status: "succeeded" } },
    heliusCounts,
  );
  const tx0 = first?.data?.[0];
  const k0 = tx0?.transaction?.message?.accountKeys?.[0];
  const creator = typeof k0 === "string" ? k0 : k0?.pubkey;
  if (!tx0 || !creator) return null;

  // 2) large (>= 0.1% supply) curve transfers before graduation, both directions
  const curveFilter = (direction: "out" | "in") => ({
    limit: 1000,
    sortOrder: "asc",
    filters: {
      status: "succeeded",
      blockTime: { lt: gradSec },
      tokenAccounts: "balanceChanged",
      tokenTransfer: { mint, direction, amount: { gte: 1e12 } },
    },
  });
  const [outTxs, inTxs] = await Promise.all([
    getAllTransactionsForAddress<RawTxLite>(curve, curveFilter("out"), heliusCounts),
    getAllTransactionsForAddress<RawTxLite>(curve, curveFilter("in"), heliusCounts),
  ]);
  if (!outTxs || !inTxs) return null;

  const rows = curveRowsFromTxs([...outTxs, ...inTxs], mint, curve);
  const features = crowdFeatures({
    ttgS: p.ttg_s != null ? Number(p.ttg_s) : null,
    p0Usd: Number(p.p0),
    mayhem: p.mayhem,
    graduatedAtSec: gradSec,
    creator,
    createSlot: Number(tx0.slot),
    curveTransfers: rows,
  });
  return { creator, createSlot: Number(tx0.slot), nCurveTxs: new Set(rows.map((r) => r.sig)).size, features };
}

async function computeAndCache(
  mint: string,
  p: PodGradRow,
  graduatedAt: string,
  heliusCounts: Record<string, number>,
): Promise<CrowdHold> {
  const inp = await computeC2Features(mint, p, heliusCounts);
  if (!inp) return crowdHold({ status: "no_data", reason: "On-chain history unavailable right now", graduatedAt });
  const { features } = inp;
  const prob = crowdHeldProbability(features);
  const calls = Object.values(heliusCounts).reduce((a, b) => a + b, 0); // ~10 Helius credits per call

  await wumpIngest(
    "wump_crowd_features",
    [
      {
        mint,
        graduated_at: graduatedAt,
        curve: p.curve,
        creator: inp.creator,
        create_slot: inp.createSlot,
        n_curve_txs: inp.nCurveTxs,
        features,
        prob,
        bucket: holdBucket(prob),
        model_version: CROWD_MODEL_VERSION,
        helius_credits: calls * 10,
        computed_at: new Date().toISOString(),
      },
    ],
    "mint",
  ).catch(() => 0);

  return crowdHold({ status: "ok", prob, graduatedAt });
}
