export const isMint = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

export const shortAddr = (s: string, n = 4) =>
  s.length > 2 * n + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s;

export const sym = (s: string | null | undefined) =>
  s ? s.trim().replace(/^[$＄]+/, "") || "???" : "???";

export function fmtPrice(p: number | null | undefined): string {
  if (p == null || !Number.isFinite(p)) return "–";
  if (p === 0) return "$0";
  if (p >= 1000) return `$${p.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (p >= 1) return `$${p.toFixed(4)}`;
  if (p >= 0.001) return `$${p.toFixed(5)}`;
  if (p >= 1e-6) return `$${p.toFixed(7).replace(/0+$/, "")}`;
  return `$${p.toExponential(2)}`;
}

export function fmtUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "–";
  const sign = v < 0 ? "-" : "";
  const a = Math.abs(v);
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  if (a >= 1) return `${sign}$${a.toFixed(0)}`;
  return `${sign}$${Number(a.toPrecision(2))}`;
}

export function fmtPct(v: number | null | undefined, digits = 0, sign = true): string {
  if (v == null || !Number.isFinite(v)) return "–";
  const pct = v * 100;
  const abs = Math.abs(pct);
  const d = abs >= 100 ? 0 : digits;
  const str = pct.toFixed(d);
  return `${sign && pct > 0 ? "+" : ""}${str}%`;
}

export function fmtSupplyPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "–";
  if (v >= 10) return `${v.toFixed(1)}%`;
  if (v >= 0.1) return `${v.toFixed(2)}%`;
  return `${v.toFixed(3)}%`;
}

export function fmtMult(m: number | null | undefined): string {
  if (m == null || !Number.isFinite(m)) return "–";
  return m >= 10 ? `${m.toFixed(1)}x` : `${m.toFixed(2).replace(/\.00$/, "")}x`;
}

export function fmtDurMin(mins: number | null | undefined): string {
  if (mins == null || !Number.isFinite(mins)) return "–";
  const m = Math.max(1, Math.round(mins));
  if (m < 60) return `~${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h < 24) return rem >= 10 ? `~${h}h ${rem}m` : `~${h}h`;
  return `~${Math.round(h / 24)}d`;
}

export function ago(t: number | string | null | undefined, now = Date.now()): string {
  if (t == null) return "–";
  const ms = now - (typeof t === "string" ? Date.parse(t) : t);
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function ipfsGateway(url: string): string {
  const m =
    url.match(/^ipfs:\/\/(?:ipfs\/)?(.+)$/) ||
    url.match(/^https?:\/\/(?:ipfs\.io|cf-ipfs\.com|cloudflare-ipfs\.com|dweb\.link|gateway\.pinata\.cloud)\/ipfs\/(.+)$/i);
  return m ? `https://pump.mypinata.cloud/ipfs/${m[1]}` : url;
}

export function proxyImg(url: string | null | undefined, size = 96, mint?: string, symbol?: string | null): string {
  const qs = new URLSearchParams();
  if (url && url.trim()) qs.set("u", url.trim());
  qs.set("s", String(size));
  if (mint) qs.set("m", mint);
  if (symbol) qs.set("sym", sym(symbol).slice(0, 6));
  return `/api/img?${qs.toString()}`;
}

/** Compact duration for window edges: "25m", "9h", "1h 30m", "<1m". */
export function fmtShortDur(mins: number | null | undefined): string {
  if (mins == null || !Number.isFinite(mins)) return "–";
  if (mins < 1) return "<1m";
  const m = Math.round(mins);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h >= 10 || rem < 5) return `${Math.round(m / 60)}h`;
  return `${h}h ${rem}m`;
}

/** "25m–9h" */
export function fmtWindow(startMin: number, endMin: number): string {
  return `${startMin < 1 ? "0" : fmtShortDur(startMin)}–${fmtShortDur(endMin)}`;
}
