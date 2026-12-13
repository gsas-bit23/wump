// VERBATIM copy of the C2 label helpers from POD (/workspace/pumped-or-dumped, apps/worker/src/study.ts @ 1e33e41,
// rule text in packages/shared/src/rules.ts). Do not edit: the forward test must use the exact label the model was
// trained/tested on. Label: held = ret_1h > 0, ret_1h = priceAt(g + 3600) / entryPrice(g) - 1 on 1-minute CoinGecko
// candles of the post-graduation pool (POD stage 1: ohlcv minute, aggregate=1, before_timestamp=g+3660, limit=80).
type Candle = [number, number, number, number, number, number]; // t,o,h,l,c,v

/** Close of the last candle that ended at or before ts (carry-forward: no candle = no trades = unchanged). */
export function priceAt(c: Candle[], ts: number, aggS: number): number | null {
  let p: number | null = null;
  for (const x of c) if (x[0] + aggS <= ts) p = x[4];
  return p;
}
/** Entry price: open of the first candle starting at/after the graduation minute (within 15 min). */
export function entryPrice(c: Candle[], gradTs: number): number | null {
  const g0 = Math.floor(gradTs / 60) * 60;
  const first = c.find((x) => x[0] >= g0);
  if (!first || first[0] > gradTs + 15 * 60) return null;
  return first[1];
}

/** POD rules.ts verdict: PUMPED iff ret_1h > 0. */
export function verdictHeld(ret1h: number | null | undefined): boolean | null {
  if (ret1h == null || !Number.isFinite(ret1h)) return null;
  return ret1h > 0;
}
