import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// Same dial mark as src/app/icon.svg, rendered to PNG for iOS home-screen icons.
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0b0a09" }}>
        <svg width="180" height="180" viewBox="0 0 32 32">
          <path d="M8.2 23.8 A11 11 0 1 1 23.8 23.8" fill="none" stroke="#efe8da" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 5 A11 11 0 0 1 26.6 13" fill="none" stroke="#6fe7e0" strokeWidth="3.4" />
          <line x1="16" y1="16" x2="24" y2="9" stroke="#ff5a1f" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="16" cy="16" r="2.6" fill="#0b0a09" stroke="#ff5a1f" strokeWidth="1.8" />
        </svg>
      </div>
    ),
    size,
  );
}
