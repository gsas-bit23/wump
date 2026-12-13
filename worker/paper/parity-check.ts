// Parity check (no DB writes): re-resolve already-scored past events with the forward-test resolver and compare
// with HitShit outcomes.time_to_peak_min (K3 label) and POD pod_graduations.ret_1h (C2 label).
// Usage: node worker/paper/parity-check.ts [nK3=6] [nC2=6]   (~1 CoinGecko credit per event)
import { supaSelect } from "../../src/lib/db.ts";
import type { Candle } from "./outcome-core.mjs";
import { resolveC2, resolveK3 } from "./logic.ts";

const nK3 = Number(process.argv[2] ?? 6), nC2 = Number(process.argv[3] ?? 6);
const CG = "https://pro-api.coingecko.com/api/v3";
const get = async (p: string) => {
  const r = await fetch(CG + p, { headers: { "x-cg-pro-api-key": process.env.COINGECKO_API_KEY ?? "" } });
  return r.ok ? r.json() : null;
};
let k3ok = 0, k3n = 0, c2ok = 0, c2n = 0;
const since = new Date(Date.now() - 60 * 3600e3).toISOString(), until = new Date(Date.now() - 30 * 3600e3).toISOString();
const shills = await supaSelect<{ id: number; ca: string; ts: string }>(`shills?ts=gte.${since}&ts=lte.${until}&select=id,ca,ts&order=id.desc&limit=200`);
const outs = await supaSelect<{ shill_id: number; time_to_peak_min: number | null; status: string }>(`outcomes?shill_id=in.(${shills.map((s) => s.id).join(",")})&status=eq.ok&select=shill_id,time_to_peak_min,status`);
const toks = await supaSelect<{ ca: string; extra: { pools?: { address: string; reserve?: number; created?: string }[] } }>(`tokens?ca=in.(${[...new Set(shills.map((s) => s.ca))].join(",")})&select=ca,extra`);
const { pickPool } = await import("./outcome-core.mjs");
for (const o of outs.slice(0, nK3)) {
  const s = shills.find((x) => x.id === o.shill_id)!;
  const pools = toks.find((t) => t.ca === s.ca)?.extra?.pools ?? [];
  const pool = pickPool(pools, Math.floor(Date.parse(s.ts) / 1000));
  if (!pool) continue;
  const t = Math.floor(Date.parse(s.ts) / 1000);
  const d = await get(`/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=15&limit=200&currency=usd&token=${s.ca}&before_timestamp=${Math.min(t + 86400 + 900, Math.floor(Date.now() / 1000))}`);
  const r = resolveK3({ id: s.id, mint: s.ca, event_ts: s.ts, win_start_min: 0, win_end_min: 30, base_start_min: 0, base_end_min: 30 }, (d?.data?.attributes?.ohlcv_list ?? []) as Candle[], Math.floor(Date.now() / 1000), {});
  k3n++;
  if (r?.ttp_min === o.time_to_peak_min) k3ok++;
  console.log("k3", s.id, "hitshit ttp", o.time_to_peak_min, "ours", r?.ttp_min, r?.status);
}
const grads = await supaSelect<{ mint: string; graduated_at: string; pool: string; ret_1h: number }>(`pod_graduations?launchpad=eq.pumpfun&ret_1h=not.is.null&pool=not.is.null&graduated_at=gte.${since}&select=mint,graduated_at,pool,ret_1h&order=graduated_at.desc&limit=${nC2}`);
for (const g of grads) {
  const gs = Math.floor(Date.parse(g.graduated_at) / 1000);
  const d = await get(`/onchain/networks/solana/pools/${g.pool}/ohlcv/minute?aggregate=1&before_timestamp=${gs + 3660}&limit=80&currency=usd&token=base`);
  const r = resolveC2({ id: 0, event_ts: g.graduated_at, prob: 0.3, base_rate: 0.27 }, (d?.data?.attributes?.ohlcv_list ?? []) as Candle[], {});
  c2n++;
  const same = r && (r.label === (g.ret_1h > 0));
  if (same) c2ok++;
  console.log("c2", g.mint.slice(0, 8), "pod ret_1h", g.ret_1h, "ours", r?.ret_1h, same ? "label=" : "LABEL DIFF");
}
console.log(`parity: K3 ttp equal ${k3ok}/${k3n}; C2 label equal ${c2ok}/${c2n}`);
