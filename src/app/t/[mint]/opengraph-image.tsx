import { ImageResponse } from "next/og";
import { supaSelect } from "@/lib/db";
import { fmtPct, fmtPrice, fmtSupplyPct, ipfsGateway, isMint, sym } from "@/lib/format";
import { buildVerdict } from "@/lib/verdict";
import type { SellMap } from "@/lib/types";

export const alt = "Wump Solana holder exit-habit history";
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
    ? await supaSelect<{ payload: SellMap }>(
        `wump_maps?mint=eq.${encodeURIComponent(mint)}&select=payload&limit=1`,
        60,
      ).catch(() => [])
    : [];

  const map = rows[0]?.payload ?? null;
  const symbol = sym(map?.token.symbol ?? mint.slice(0, 6));
  const priceStr = map?.token.priceUsd ? fmtPrice(map.token.priceUsd) : "";
  const verdict = map
    ? buildVerdict({
        nextWall: map.whales.nextWall,
        inSellZoneSupplyPct: map.whales.inSellZoneSupplyPct,
        analyzedWhales: map.whales.analyzedCount,
        kols: map.kols,
        crowd: map.crowd,
      }).verdict
    : "Paste any Solana token on wump to inspect past exit habits of today's top holders. Historical — not a prediction.";
  const walls = (map?.whales.walls ?? []).slice(0, 4);
  const maxSupply = Math.max(10, ...walls.map((w) => w.supplyPct));
  const logoUrl = await fetchLogoDataUri(map?.token.image);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "linear-gradient(135deg, #070b17 0%, #0e1733 65%, #190f2e 100%)",
          color: "#eef3ff",
          padding: 54,
          fontFamily: "sans-serif",
        }}
      >
        {/* Top bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
            <div style={{ fontSize: 54, fontWeight: 900, color: "#b8f53a", letterSpacing: -1 }}>
              wump
            </div>
            <div style={{ fontSize: 24, color: "#8e9cc7" }}>past exit habits of top holders</div>
          </div>
          {priceStr ? (
            <div
              style={{
                fontSize: 28,
                fontWeight: 800,
                color: "#eef3ff",
                background: "#172347",
                border: "2px solid #233362",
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
                  border: "6px solid #f6c235",
                  background: "#172347",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                  fontSize: 38,
                  fontWeight: 900,
                  color: "#f6c235",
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
                <div style={{ fontSize: 22, color: "#8e9cc7", marginTop: 6 }}>
                  {`${mint.slice(0, 6)}...${mint.slice(-6)}`}
                </div>
              </div>
            </div>

            <div
              style={{
                marginTop: 24,
                background: "rgba(184, 245, 58, 0.10)",
                border: "2px solid rgba(184, 245, 58, 0.45)",
                borderRadius: 20,
                padding: "22px 26px",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ fontSize: 18, fontWeight: 800, color: "#b8f53a", letterSpacing: 2 }}>
                HISTORICAL PATTERN SUMMARY
              </div>
              <div
                style={{
                  fontSize: verdict.length > 160 ? 22 : verdict.length > 110 ? 25 : 28,
                  fontWeight: 800,
                  lineHeight: 1.25,
                  color: "#eef3ff",
                }}
              >
                {verdict.slice(0, 230)}
              </div>
            </div>
          </div>

          {/* Right: Mini Sell-Wall Ladder */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 0.85,
              background: "rgba(17, 26, 52, 0.85)",
              border: "2px solid #233362",
              borderRadius: 22,
              padding: 24,
              justifyContent: "space-between",
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 800, color: "#f6c235", letterSpacing: 1.5 }}>
              HISTORICAL EXIT CLUSTERS
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 12, flex: 1, justifyContent: "center" }}>
              {walls.length > 0 ? (
                [...walls]
                  .sort((a, b) => b.centerPriceUsd - a.centerPriceUsd)
                  .map((w) => {
                    const widthPct = Math.min(100, Math.max(14, Math.round((w.supplyPct / maxSupply) * 100)));
                    const barColor = w.inSellZone ? "#ff3d9a" : "#f6c235";
                    return (
                      <div key={w.id} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20, fontWeight: 700 }}>
                          <span style={{ color: "#eef3ff" }}>{fmtPrice(w.centerPriceUsd)}</span>
                          <span style={{ color: barColor }}>
                            {`${fmtSupplyPct(w.supplyPct)} · ${w.inSellZone ? "AT/BELOW SPOT" : fmtPct(w.pctFromCurrent, 0)}`}
                          </span>
                        </div>
                        <div style={{ width: "100%", height: 14, background: "#0c1327", borderRadius: 8, display: "flex", overflow: "hidden" }}>
                          <div style={{ width: `${widthPct}%`, height: "100%", background: barColor, borderRadius: 8 }} />
                        </div>
                      </div>
                    );
                  })
              ) : (
                <div style={{ fontSize: 22, color: "#8e9cc7" }}>
                  Past exit multiples of today&apos;s top holders mapped on-demand
                </div>
              )}
            </div>

            <div style={{ fontSize: 16, color: "#8e9cc7", display: "flex", justifyContent: "space-between" }}>
              <span>{map ? `${map.whales.analyzedCount} whales profiled` : "Solana on-chain"}</span>
              <span>{map && map.kols.recent7dCalls > 0 ? `${map.kols.recent7dCalls} KOL calls (7d)` : "Free MCP + Web"}</span>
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
            color: "#8e9cc7",
          }}
        >
          <span>Historical — not a prediction · Data by Coingecko API · Solana via Helius</span>
          <span style={{ color: "#b8f53a", fontWeight: 700 }}>wump</span>
        </div>
      </div>
    ),
    size,
  );
}
