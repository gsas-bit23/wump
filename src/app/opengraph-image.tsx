import { ImageResponse } from "next/og";
import R from "@/data/method-results.json";

// Site-wide share card for /, /track, /accuracy and /docs (token pages have their own live card).
// Every number comes from src/data/method-results.json (the pre-registered TEST results).
export const alt = "wump: know when callers dump. Pre-registered, held-out tested Solana KOL timing windows and pump.fun hold odds.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const n = (v: number) => v.toLocaleString("en-US");

export default function Image() {
  const k = R.kol.test;
  const c = R.crowd.test;
  const stat = (big: string, small: string, sub: string, color: string) => (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, border: "1px solid #3a342c", borderRadius: 14, padding: "26px 30px", background: "#141210" }}>
      <div style={{ display: "flex", fontSize: 22, letterSpacing: 3, color: "#a59d90" }}>{sub}</div>
      <div style={{ display: "flex", alignItems: "baseline", marginTop: 14 }}>
        <div style={{ fontSize: 76, fontWeight: 700, color }}>{big}</div>
        <div style={{ fontSize: 30, color: "#a59d90", marginLeft: 16 }}>{small}</div>
      </div>
    </div>
  );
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
          padding: 56,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline" }}>
          <div style={{ fontSize: 64, fontWeight: 700, color: "#d4ff3a" }}>wump</div>
          <div style={{ fontSize: 28, color: "#a59d90", marginLeft: 20 }}>Solana · KOL calls · pump.fun</div>
        </div>
        <div style={{ display: "flex", fontSize: 72, fontWeight: 700, marginTop: 26, lineHeight: 1.05 }}>
          Know when callers <span style={{ color: "#ff5a1f", marginLeft: 20 }}>dump.</span>
        </div>
        <div style={{ display: "flex", gap: 24, marginTop: 40 }}>
          {stat(pct(k.hit), `vs ${pct(k.hitPooled)} generic`, `CALLER WINDOWS · ${n(k.nCalls)} HELD-OUT CALLS`, "#6fe7e0")}
          {stat(`+${(c.bss * 100).toFixed(1)}%`, "Brier skill", `HOLD ODDS · ${n(c.n)} HELD-OUT GRADUATES`, "#d4ff3a")}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "auto", fontSize: 24, color: "#a59d90" }}>
          <div style={{ display: "flex" }}>Pre-registered · past patterns, not advice · Data by Coingecko API</div>
          <div style={{ display: "flex", color: "#d4ff3a" }}>free · no wallet</div>
        </div>
      </div>
    ),
    size,
  );
}
