// Outcome methodology shared by the Next.js app and batch scripts.
// candles: [[tsSec, open, high, low, close, volume], ...] in any order.
export const HIT_PEAK = 0.3; // peak within 24h must reach +30%
export const HIT_FLOOR = -0.5; // and 24h return must stay above -50%
export const LATE_SEC = 2 * 3600;

export function isHit(o) {
  return o && o.status === "ok" && o.peak_ret >= HIT_PEAK && o.ret_24h > HIT_FLOOR;
}

/** Compute one shill outcome. tSec = shill unix seconds, nowSec = current time. */
export function computeOutcome(candlesIn, tSec, intervalSec, nowSec = Math.floor(Date.now() / 1000)) {
  if (!candlesIn || !candlesIn.length) return { status: "no_data" };
  const c = [...candlesIn].sort((a, b) => a[0] - b[0]);
  // entry candle: the one containing T, else first candle starting after T
  let ei = c.findIndex((k) => k[0] <= tSec && tSec < k[0] + intervalSec);
  if (ei < 0) ei = c.findIndex((k) => k[0] > tSec);
  if (ei < 0) return { status: "no_data" };
  if (c[ei][0] - tSec > LATE_SEC) return { status: "late_data" };
  const priceAt = c[ei][4];
  if (!(priceAt > 0)) return { status: "no_data" };
  const end = tSec + 24 * 3600;
  if (end > nowSec) return { status: "pending", price_at: priceAt };
  let peak = priceAt, peakTs = c[ei][0], low = priceAt;
  let p1h = priceAt, p24 = priceAt;
  for (let i = ei + 1; i < c.length; i++) {
    const k = c[i];
    if (k[0] > end) break;
    if (k[2] > peak) { peak = k[2]; peakTs = k[0]; }
    if (k[3] < low) low = k[3];
    if (k[0] <= tSec + 3600) p1h = k[4];
    p24 = k[4];
  }
  const r = (x) => Math.round(x * 1e6) / 1e6;
  return {
    status: "ok",
    price_at: priceAt,
    ret_1h: r(p1h / priceAt - 1),
    ret_24h: r(p24 / priceAt - 1),
    peak_ret: r(peak / priceAt - 1),
    dump_ret: r(low / priceAt - 1),
    time_to_peak_min: Math.max(0, Math.round((peakTs - tSec) / 60)),
  };
}

/** Choose pool for a shill time: highest-liquidity pool created before T+1h, else the main pool. */
export function pickPool(pools, tSec) {
  if (!pools || !pools.length) return null;
  const ok = pools.filter((p) => !p.created || Date.parse(p.created) / 1000 <= tSec + 3600);
  const pick = (ok.length ? ok : pools).reduce((a, b) => ((b.reserve || 0) > (a.reserve || 0) ? b : a));
  return pick.address;
}
