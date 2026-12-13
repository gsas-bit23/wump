import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;
const TOTAL_BUDGET_MS = 9500;
const PER_ATTEMPT_MS = 3200;

const SLOW_IPFS_HOSTS = new Set([
  "ipfs.io",
  "gateway.pinata.cloud",
  "cf-ipfs.com",
  "cloudflare-ipfs.com",
  "dweb.link",
]);

const PUBLIC_IPFS_GATEWAYS = [
  "https://pump.mypinata.cloud/ipfs/",
  "https://ipfs.filebase.io/ipfs/",
  "https://dweb.link/ipfs/",
  "https://w3s.link/ipfs/",
  "https://gateway.pinata.cloud/ipfs/",
  "https://ipfs.io/ipfs/",
];

const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; Wump-ImageProxy/1.0)",
  Accept: "image/avif,image/webp,image/apng,image/png,image/jpeg,image/gif,image/*,*/*;q=0.8",
};

function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) {
    return true;
  }
  if (h.includes(":")) {
    return h === "::1" || h === "::" || /^(fe80|fc|fd|::ffff:)/i.test(h);
  }
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function parseSafeHttpUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (isPrivateHost(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
}

function extractIpfsPath(raw: string): string | null {
  const m1 = raw.match(/^ipfs:\/\/(?:ipfs\/)?([^?#\s]+)/i);
  if (m1) return m1[1].replace(/^\/+/, "");
  const m2 = raw.match(/^https?:\/\/[^/\s]+\/ipfs\/([^?#\s]+)/i);
  if (m2) return m2[1].replace(/^\/+/, "");
  return null;
}

function buildCandidates(rawUrl: string, size: number): string[] {
  const trimmed = rawUrl.trim();
  const out: string[] = [];
  const add = (u: string) => {
    if (u && !out.includes(u)) out.push(u);
  };

  const ipfsPath = extractIpfsPath(trimmed);
  let wsrvSource: string | null = null;

  if (/^https?:\/\//i.test(trimmed)) {
    const parsed = parseSafeHttpUrl(trimmed);
    if (!parsed) return [];
    const host = parsed.hostname.toLowerCase();
    const isSlowIpfs = ipfsPath != null && SLOW_IPFS_HOSTS.has(host);

    if (!isSlowIpfs) {
      add(parsed.toString());
      wsrvSource = parsed.toString();
    }
    if (ipfsPath) {
      for (const gw of PUBLIC_IPFS_GATEWAYS) add(`${gw}${ipfsPath}`);
      if (!wsrvSource) wsrvSource = `https://pump.mypinata.cloud/ipfs/${ipfsPath}`;
    }
    if (isSlowIpfs) add(parsed.toString());
  } else if (ipfsPath) {
    for (const gw of PUBLIC_IPFS_GATEWAYS) add(`${gw}${ipfsPath}`);
    wsrvSource = `https://pump.mypinata.cloud/ipfs/${ipfsPath}`;
  } else {
    return [];
  }

  if (wsrvSource) {
    add(`https://wsrv.nl/?url=${encodeURIComponent(wsrvSource)}&w=${size}&h=${size}&fit=cover&output=webp`);
  }
  return out;
}

function sniffImageMime(buf: Uint8Array, headerCt: string | null): string | null {
  if (buf.byteLength === 0) return null;
  if (buf.byteLength >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.byteLength >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.byteLength >= 6 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return "image/gif";
  if (buf.byteLength >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return "image/webp";
  if (buf.byteLength >= 12 && buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) {
    const brand = String.fromCharCode(buf[8], buf[9], buf[10], buf[11]);
    if (brand === "avif" || brand === "avis" || brand === "mif1") return "image/avif";
  }
  if (buf.byteLength >= 4 && buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return "image/x-icon";
  if (buf.byteLength >= 2 && buf[0] === 0x42 && buf[1] === 0x4d) return "image/bmp";

  const baseCt = (headerCt ?? "").split(";")[0].trim().toLowerCase();
  if (!baseCt.startsWith("image/")) return null;
  const head = new TextDecoder("utf-8", { fatal: false }).decode(buf.subarray(0, 256)).trimStart().toLowerCase();
  if (head.startsWith("<!doctype html") || head.startsWith("<html") || head.startsWith("{")) return null;
  if (baseCt === "image/svg+xml") {
    if (!head.includes("<svg")) return null;
    return "image/svg+xml; charset=utf-8";
  }
  return baseCt;
}

async function readBounded(res: Response, maxBytes: number): Promise<Uint8Array | null> {
  const lenHeader = res.headers.get("content-length");
  if (lenHeader) {
    const n = Number(lenHeader);
    if (Number.isFinite(n) && n > maxBytes) return null;
  }
  if (!res.body) {
    const ab = await res.arrayBuffer();
    return ab.byteLength <= maxBytes ? new Uint8Array(ab) : null;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function fetchImageCandidate(url: string, timeoutMs: number): Promise<{ body: Uint8Array; contentType: string; host: string } | null> {
  let current = url;
  for (let hops = 0; hops < 4; hops++) {
    const parsed = parseSafeHttpUrl(current);
    if (!parsed) return null;
    const res = await fetch(parsed.toString(), {
      headers: FETCH_HEADERS,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      res.body?.cancel().catch(() => {});
      if (!loc) return null;
      try {
        current = new URL(loc, parsed).toString();
      } catch {
        return null;
      }
      continue;
    }
    if (!res.ok) {
      res.body?.cancel().catch(() => {});
      return null;
    }
    const ct = res.headers.get("content-type");
    const baseCt = (ct ?? "").split(";")[0].trim().toLowerCase();
    if (baseCt && !baseCt.startsWith("image/") && baseCt !== "application/octet-stream" && baseCt !== "binary/octet-stream") {
      res.body?.cancel().catch(() => {});
      return null;
    }
    const body = await readBounded(res, MAX_BYTES);
    if (!body) return null;
    const mime = sniffImageMime(body, ct);
    if (!mime) return null;
    return { body, contentType: mime, host: parsed.hostname };
  }
  return null;
}

function hashSeed(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function deterministicAvatarSvg(seed: string, symbol: string | null, size: number): string {
  const h = hashSeed(seed || "wump");
  const hue1 = h % 360;
  const hue2 = (hue1 + 48 + ((h >>> 8) % 60)) % 360;
  const accent = (hue1 + 180) % 360;
  const cleanSym = (symbol ?? "").trim().replace(/^[$＄]+/, "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 3).toUpperCase() || "?";
  const fontSize = cleanSym.length >= 3 ? 28 : cleanSym.length === 2 ? 34 : 40;
  const cx1 = 20 + ((h >>> 12) % 60);
  const cy1 = 18 + ((h >>> 16) % 32);
  const cx2 = 20 + ((h >>> 20) % 60);
  const cy2 = 55 + ((h >>> 24) % 30);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">`,
    `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="hsl(${hue1} 82% 54%)"/><stop offset="100%" stop-color="hsl(${hue2} 78% 36%)"/></linearGradient></defs>`,
    `<rect width="100" height="100" fill="url(#bg)"/>`,
    `<circle cx="${cx1}" cy="${cy1}" r="28" fill="hsl(${accent} 90% 65%)" opacity="0.22"/>`,
    `<circle cx="${cx2}" cy="${cy2}" r="22" fill="#070d1f" opacity="0.22"/>`,
    `<text x="50" y="52" text-anchor="middle" dominant-baseline="central" font-family="system-ui,-apple-system,sans-serif" font-size="${fontSize}" font-weight="900" fill="#ffffff" letter-spacing="-0.5">${escapeXml(cleanSym)}</text>`,
    `</svg>`,
  ].join("");
}

function avatarResponse(seed: string, symbol: string | null, size: number, reason: "avatar" | "fallback"): Response {
  const svg = deterministicAvatarSvg(seed, symbol, size);
  const cacheControl = reason === "avatar" ? "public, max-age=86400, s-maxage=86400, immutable" : "public, max-age=300, s-maxage=300";
  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Wump-Img": reason,
    },
  });
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const rawUrl = sp.get("u")?.trim() ?? "";
  const mint = sp.get("m")?.trim() ?? "";
  const symbol = sp.get("sym")?.trim() ?? null;
  const rawSize = Number(sp.get("s") ?? "128");
  const size = Number.isFinite(rawSize) ? Math.max(32, Math.min(512, Math.round(rawSize))) : 128;
  const seed = mint || rawUrl || symbol || "wump";

  if (!rawUrl) return avatarResponse(seed, symbol, size, "avatar");
  const candidates = buildCandidates(rawUrl, size);
  if (!candidates.length) return avatarResponse(seed, symbol, size, "avatar");

  const deadline = Date.now() + TOTAL_BUDGET_MS;
  for (const candidate of candidates) {
    const remaining = deadline - Date.now();
    if (remaining < 400) break;
    try {
      const hit = await fetchImageCandidate(candidate, Math.min(PER_ATTEMPT_MS, remaining));
      if (hit) {
        return new Response(Buffer.from(hit.body), {
          status: 200,
          headers: {
            "Content-Type": hit.contentType,
            "Cache-Control": "public, max-age=86400, s-maxage=86400, immutable",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "X-Wump-Img": "hit",
          },
        });
      }
    } catch {
      // try next
    }
  }
  return avatarResponse(seed, symbol, size, "fallback");
}
