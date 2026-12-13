"use client";
import { useId, useState } from "react";
import { proxyImg } from "@/lib/format";

function hashHue(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

/**
 * Original Wump mascot SVG (adapted from POD's coin-buddy character):
 * A bold gold-and-navy whale-radar coin character scanning for sell walls.
 */
export default function WumpMascot({
  size = 64,
  animate = true,
  className = "",
}: {
  size?: number;
  animate?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "x").replace(/[^a-zA-Z0-9_-]/g, "") || "wm";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      className={`${animate ? "wump-bob" : ""} ${className}`}
      role="img"
      aria-label="Wump mascot"
    >
      <defs>
        <linearGradient id={`wg${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffe47a" />
          <stop offset="50%" stopColor="#f6c235" />
          <stop offset="100%" stopColor="#c7830a" />
        </linearGradient>
        <linearGradient id={`wv${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#b8f53a" />
          <stop offset="100%" stopColor="#38bdf8" />
        </linearGradient>
      </defs>
      {/* Whale tail fin behind coin */}
      <path
        d="M90 66 C106 60 112 46 114 38 C104 42 98 48 93 52 C98 44 98 34 94 26 C87 35 84 46 84 56 Z"
        fill="#ff3d9a"
        stroke="#070b17"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Left arm holding mini sell-wall chart sign */}
      <path d="M28 66 C18 66 14 72 12 79" stroke="#070b17" strokeWidth="9" fill="none" strokeLinecap="round" />
      <path d="M28 66 C18 66 14 72 12 79" stroke={`url(#wg${uid})`} strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx="11" cy="81" r="6" fill="#eef3ff" stroke="#070b17" strokeWidth="2.5" />

      {/* Legs */}
      <path d="M48 94 L46 108" stroke="#070b17" strokeWidth="9" strokeLinecap="round" />
      <path d="M48 94 L46 108" stroke="#eef3ff" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="43" cy="110" rx="10" ry="5" fill="#b8f53a" stroke="#070b17" strokeWidth="2.5" />

      <path d="M72 94 L74 108" stroke="#070b17" strokeWidth="9" strokeLinecap="round" />
      <path d="M72 94 L74 108" stroke="#eef3ff" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="77" cy="110" rx="10" ry="5" fill="#b8f53a" stroke="#070b17" strokeWidth="2.5" />

      {/* Coin rim + body */}
      <circle cx="56" cy="60" r="36" fill="#9c6204" stroke="#070b17" strokeWidth="3" />
      <circle cx="60" cy="58" r="36" fill={`url(#wg${uid})`} stroke="#070b17" strokeWidth="3" />
      <circle cx="60" cy="58" r="29" fill="#111a34" stroke="#070b17" strokeWidth="2.5" />

      {/* Radar visor */}
      <rect x="37" y="43" width="46" height="17" rx="8.5" fill={`url(#wv${uid})`} stroke="#070b17" strokeWidth="2.5" />
      {/* Visor scan line + glint */}
      <line x1="44" y1="51.5" x2="76" y2="51.5" stroke="#070b17" strokeWidth="2.2" strokeDasharray="4 3" />
      <circle cx="52" cy="51.5" r="3.2" fill="#070b17" />
      <circle cx="68" cy="51.5" r="3.2" fill="#070b17" />
      <path d="M42 46 L52 46" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.8" />

      {/* Cheeky grin */}
      <path d="M48 68 Q60 77 72 68" stroke="#f6c235" strokeWidth="3.5" fill="none" strokeLinecap="round" />

      {/* Water spout radar ping */}
      <path d="M60 22 C60 12 52 9 47 13" stroke="#38bdf8" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M60 22 C60 12 68 9 73 13" stroke="#38bdf8" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Static round token or KOL avatar served through /api/img with deterministic fallback. */
export function TokenLogo({
  image,
  mint,
  symbol,
  size = 40,
  ringClass = "ring-gold/60",
}: {
  image: string | null | undefined;
  mint: string;
  symbol?: string | null;
  size?: number;
  ringClass?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const src = proxyImg(image, Math.max(64, size * 2), mint, symbol);
  const hue = hashHue(mint);

  if (failedUrl !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={symbol ? `$${symbol}` : ""}
        width={size}
        height={size}
        onError={() => setFailedUrl(src)}
        className={`shrink-0 rounded-full bg-panel2 object-cover ring-2 ${ringClass}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white ring-2 ${ringClass}`}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, hsl(${hue} 82% 56%), hsl(${(hue + 56) % 360} 76% 38%))`,
      }}
    >
      {(symbol || "?").slice(0, 3).toUpperCase()}
    </span>
  );
}
