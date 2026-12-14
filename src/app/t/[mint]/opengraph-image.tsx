import { ImageResponse } from "next/og";
import { supaSelect } from "@/lib/db";
import { fmtPrice, fmtWindow, ipfsGateway, isMint, sym } from "@/lib/format";
import { TOKEN_REPORT_SCHEMA_VERSION } from "@/lib/token-report";
import { buildVerdict } from "@/lib/verdict";
import type { TokenReport } from "@/lib/types";

export const alt = "wump: when callers usually dump, and will it hold";

const L1440 = Math.log1p(1440);
const xPct = (min: number) => Math.round((Math.log1p(Math.max(0, Math.min(1440, min))) / L1440) * 1000) / 10;
const HOLD: Record<string, { label: string; color: string }> = {
  low: { label: "LOW", color: "#ff5a1f" },
  medium: { label: "MED", color: "#ffc23d" },
  high: { label: "HIGH", color: "#d4ff3a" },
};
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

async function fetchLogoDataUri(rawImg: string | null | undefined): Promise<string | null> {
  if (!rawImg) return null;
  const gw = ipfsGateway(rawImg);
  const candidates = [
    `https://wsrv.nl/?url=${encodeURIComponent(gw)}&w=160&h=160&fit=cover&output=png`,
    gw,
  ];
  for (const url of candidates) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (!r.ok) continue;
      const ct = (r.headers.get("content-type") || "image/png").split(";")[0].trim();
      if (!ct.startsWith("image/")) continue;
      const ab = await r.arrayBuffer();
      if (ab.byteLength === 0 || ab.byteLength > 2 * 1024 * 1024) continue;
      const b64 = Buffer.from(ab).toString("base64");
      return `data:${ct};base64,${b64}`;
    } catch {
      // try next
    }
  }
  return null;
}

export default async function Image({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const rows = isMint(mint)
    ? await supaSelect<{ payload: TokenReport }>(
        `wump_maps?mint=eq.${encodeURIComponent(mint)}&select=payload&limit=1`,
        60,
      ).catch(() => [])
    : [];

  const payload = rows[0]?.payload ?? null;
  const report = payload?.schemaVersion === TOKEN_REPORT_SCHEMA_VERSION ? payload : null;
  const symbol = sym(report?.token.symbol ?? mint.slice(0, 6));
  const priceStr = report?.token.priceUsd ? fmtPrice(report.token.priceUsd) : "";
  const verdict = report
    ? buildVerdict({ kols: report.kols, crowd: report.crowd }).verdict
    : "Paste any Solana token on wump: see when the callers who posted it usually saw their calls peak, and whether fresh graduates tend to hold.";
  const head = report?.kols.headline ?? null;
  const win = head
    ? { s: head.windowStartMin, e: head.windowEndMin, who: head.source === "kol" ? head.displayName : "all tracked callers" }
    : report?.kols.pooledWindow
      ? { s: report.kols.pooledWindow.startMin, e: report.kols.pooledWindow.endMin, who: "no caller on this token · all-caller reference" }
      : null;
  const hold = report?.crowd.bucket ? HOLD[report.crowd.bucket] : null;
  const logoUrl = await fetchLogoDataUri(report?.token.image);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "linear-gradient(135deg, #0b0a09 0%, #141210 70%, #1e1410 100%)",
          color: "#efe8da",
          padding: 54,
          fontFamily: "sans-serif",
        }}
      >
        {/* Top bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
            <div style={{ fontSize: 54, fontWeight: 900, color: "#d4ff3a", letterSpacing: -1 }}>
              wump
            </div>
            <div style={{ fontSize: 24, color: "#a59d90" }}>know when callers dump</div>
          </div>
          {priceStr ? (
            <div
              style={{
                fontSize: 28,
                fontWeight: 800,
                color: "#efe8da",
                background: "#1e1b18",
                border: "2px solid #2c2824",
                borderRadius: 14,
                padding: "8px 18px",
                display: "flex",
              }}
            >
              {priceStr}
            </div>
          ) : null}
        </div>

        {/* Main body */}
        <div style={{ display: "flex", gap: 40, marginTop: 36, flex: 1 }}>
          {/* Left: Token + Verdict */}
          <div style={{ display: "flex", flexDirection: "column", flex: 1.15, justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
              <div
                style={{
                  width: 112,
                  height: 112,
                  borderRadius: 112,
                  border: "6px solid #ffc23d",
                  background: "#1e1b18",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                  fontSize: 38,
                  fontWeight: 900,
                  color: "#ffc23d",
                }}
              >
                {logoUrl ? (
                  <img src={logoUrl} width={100} height={100} style={{ objectFit: "cover" }} alt="" />
                ) : (
                  symbol.slice(0, 3).toUpperCase()
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ fontSize: 64, fontWeight: 900, lineHeight: 1.05 }}>
                  {`$${symbol.slice(0, 12)}`}
                </div>
                <div style={{ fontSize: 22, color: "#a59d90", marginTop: 6 }}>
                  {`${mint.slice(0, 6)}...${mint.slice(-6)}`}
                </div>
              </div>
            </div>

            <div
              style={{
                marginTop: 24,
                background: "rgba(212, 255, 58, 0.10)",
                border: "2px solid rgba(212, 255, 58, 0.45)",
                borderRadius: 20,
                padding: "22px 26px",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ fontSize: 18, fontWeight: 800, color: "#d4ff3a", letterSpacing: 2 }}>
                WUMP SAYS
              </div>
              <div
                style={{
                  fontSize: verdict.length > 160 ? 22 : verdict.length > 110 ? 25 : 28,
                  fontWeight: 800,
                  lineHeight: 1.25,
                  color: "#efe8da",
                }}
              >
                {verdict.slice(0, 230)}
              </div>
            </div>
          </div>

          {/* Right: caller window timeline + hold odds */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 0.85,
              background: "rgba(20, 18, 16, 0.9)",
              border: "2px solid #2c2824",
              borderRadius: 22,
              padding: 24,
              justifyContent: "space-between",
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 800, color: "#6fe7e0", letterSpacing: 1.5, display: "flex" }}>
              WHEN CALLERS USUALLY DUMP
            </div>
            {win ? (
              <div style={{ display: "flex", flexDirection: "column", marginTop: 8 }}>
                <div style={{ fontSize: 44, fontWeight: 900, color: "#efe8da", display: "flex" }}>{fmtWindow(win.s, win.e)}</div>
                <div style={{ fontSize: 18, color: "#a59d90", display: "flex" }}>
                  {`after posting · ${win.who.slice(0, 28)}`}
                </div>
                <div style={{ position: "relative", marginTop: 18, height: 26, background: "#141210", borderRadius: 8, display: "flex" }}>
                  <div
                    style={{
                      position: "absolute",
                      left: `${xPct(win.s)}%`,
                      width: `${Math.max(2, xPct(win.e) - xPct(win.s))}%`,
                      top: 0,
                      bottom: 0,
                      background: "rgba(111, 231, 224, 0.75)",
                      borderRadius: 8,
                    }}
                  />
                </div>
                <div style={{ position: "relative", height: 22, fontSize: 15, color: "#a59d90", marginTop: 6, display: "flex" }}>
                  {[
                    { t: "call", m: 0 },
                    { t: "10m", m: 10 },
                    { t: "1h", m: 60 },
                    { t: "6h", m: 360 },
                    { t: "24h", m: 1440 },
                  ].map((k) => (
                    <span key={k.t} style={{ position: "absolute", left: `${Math.min(92, xPct(k.m))}%`, display: "flex" }}>
                      {k.t}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 22, color: "#a59d90", display: "flex" }}>No tracked caller yet</div>
            )}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#a59d90", letterSpacing: 1.5, display: "flex" }}>WILL IT HOLD?</div>
              <div
                style={{
                  display: "flex",
                  fontSize: 32,
                  fontWeight: 900,
                  color: hold ? hold.color : "#a59d90",
                  border: `3px solid ${hold ? hold.color : "#2c2824"}`,
                  borderRadius: 14,
                  padding: "2px 16px",
                }}
              >
                {hold ? hold.label : "no data"}
              </div>
            </div>
          </div>
        </div>

        {/* Footer attribution */}
        <div
          style={{
            marginTop: 26,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 20,
            color: "#a59d90",
          }}
        >
          <span>Past patterns, not advice · Data by Coingecko API · Solana via Helius</span>
          <span style={{ color: "#d4ff3a", fontWeight: 700 }}>wump</span>
        </div>
      </div>
    ),
    size,
  );
}
