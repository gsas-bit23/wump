import crypto from "node:crypto";

/**
 * Rate-limit identity for a request: the client IP from x-forwarded-for (set by Vercel's edge, not spoofable there),
 * with IPv6 addresses collapsed to their /64 prefix. A single IPv6 client usually controls a whole /64, so keying on the
 * full address would let it rotate addresses and skip the per-IP limits that protect CoinGecko credits.
 */
export function rateLimitSubject(ip: string): string {
  const raw = ip.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const mapped = raw.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  if (!raw.includes(":")) return raw || "unknown";
  // expand "::" and keep the first four hextets
  const [head, tail = ""] = raw.toLowerCase().split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = raw.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return `${full.slice(0, 4).map((x) => (x || "0").replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export function clientIpHash(headers: Headers, salt: string): string {
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = fwd || headers.get("x-real-ip") || "unknown";
  return crypto.createHash("sha256").update(`${salt}:${rateLimitSubject(ip)}`).digest("hex").slice(0, 16);
}
