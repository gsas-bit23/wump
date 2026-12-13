"use client";
import { useEffect, useRef } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  createSeriesMarkers,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from "lightweight-charts";
import CgBadge from "./CgBadge";
import { fmtWindow } from "@/lib/format";
import type { KolCallSignal, TokenReport } from "@/lib/types";

function fmtAxisPrice(p: number): string {
  if (!Number.isFinite(p) || p <= 0) return "";
  if (p >= 1) return p.toFixed(4);
  if (p >= 0.001) return p.toFixed(5);
  const n = Number(p.toPrecision(3));
  return n < 1e-4 ? n.toExponential(2) : String(n);
}

const MAX_FUTURE_STEPS = 160;

/** CoinGecko OHLCV candles + the selected caller's past-peak window as a shaded band (timing only). */
export default function TokenChart({
  report,
  focus,
}: {
  report: TokenReport;
  focus: KolCallSignal | null;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const bars = report.candles.bars;
  const signals = report.kols.signals;

  useEffect(() => {
    if (!boxRef.current || !bars.length) return;

    const chart = createChart(boxRef.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#8e9cc7",
        fontFamily: "var(--font-jbmono), ui-monospace, monospace",
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(35, 51, 98, 0.45)" },
        horzLines: { color: "rgba(35, 51, 98, 0.45)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#233362", scaleMargins: { top: 0.1, bottom: 0.18 } },
      timeScale: { borderColor: "#233362", timeVisible: true, secondsVisible: false },
      localization: { priceFormatter: fmtAxisPrice },
    });

    // Caller window band (drawn first so candles sit on top)
    const band = chart.addSeries(HistogramSeries, {
      priceScaleId: "band",
      lastValueVisible: false,
      priceLineVisible: false,
      color: "rgba(56, 189, 248, 0.16)",
    });
    chart.priceScale("band").applyOptions({ scaleMargins: { top: 0, bottom: 0 }, visible: false });

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: "#b8f53a",
      downColor: "#ff3d9a",
      borderVisible: false,
      wickUpColor: "#b8f53a",
      wickDownColor: "#ff3d9a",
      priceFormat: { type: "custom", formatter: fmtAxisPrice, minMove: 1e-12 },
    });

    const vol = chart.addSeries(HistogramSeries, {
      priceScaleId: "vol",
      priceFormat: { type: "volume" },
      color: "#233362",
      lastValueVisible: false,
      priceLineVisible: false,
    });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });

    const dedup = new Map<number, (typeof bars)[number]>();
    for (const b of bars) dedup.set(b[0], b);
    const clean = [...dedup.values()].sort((a, b) => a[0] - b[0]);
    const firstT = clean[0][0];
    const lastT = clean[clean.length - 1][0];
    const step = clean.length >= 2 ? Math.max(60, clean[1][0] - clean[0][0]) : 900;

    // Extend the time axis with empty slots when the focused window runs past the last candle
    const future: number[] = [];
    if (focus && focus.windowEndSec > lastT && focus.windowStartSec - lastT < step * MAX_FUTURE_STEPS) {
      for (let t = lastT + step; t <= focus.windowEndSec + step && future.length < MAX_FUTURE_STEPS; t += step) {
        future.push(t);
      }
    }

    candles.setData([
      ...clean.map((c) => ({ time: c[0] as UTCTimestamp, open: c[1], high: c[2], low: c[3], close: c[4] })),
      ...future.map((t) => ({ time: t as UTCTimestamp }) as WhitespaceData<Time>),
    ]);
    vol.setData(
      clean.map((c) => ({
        time: c[0] as UTCTimestamp,
        value: c[5],
        color: c[4] >= c[1] ? "rgba(184, 245, 58, 0.22)" : "rgba(255, 61, 154, 0.22)",
      })),
    );

    if (focus) {
      const times = [...clean.map((c) => c[0]), ...future];
      // a bar [t, t+step) overlaps the window [start, end]
      band.setData(
        times.map((t) => ({
          time: t as UTCTimestamp,
          value: t + step > focus.windowStartSec && t <= focus.windowEndSec ? 1 : 0,
        })),
      );
    }

    // Call markers (up to 5 callers)
    const snap = (ts: number): UTCTimestamp => {
      let best = clean[0][0];
      let bestD = Infinity;
      for (const c of clean) {
        const d = Math.abs(c[0] - ts);
        if (d < bestD) {
          bestD = d;
          best = c[0];
        }
      }
      return best as UTCTimestamp;
    };
    const markers: SeriesMarker<Time>[] = [];
    const shown = [...signals.slice(0, 5)];
    if (focus && !shown.some((s) => s.channel === focus.channel)) shown.push(focus);
    for (const k of shown) {
      if (k.shillTsSec < firstT - step || k.shillTsSec > lastT + step) continue;
      const isFocus = focus?.channel === k.channel;
      markers.push({
        time: snap(k.shillTsSec),
        position: "belowBar",
        color: isFocus ? "#38bdf8" : "#8e9cc7",
        shape: "arrowUp",
        text: isFocus ? `call: ${k.displayName.slice(0, 16)}` : "",
      });
    }
    markers.sort((a, b) => (a.time as number) - (b.time as number));
    createSeriesMarkers(candles, markers);

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [bars, signals, focus]);

  const outOfRange =
    focus &&
    bars.length > 0 &&
    (focus.windowEndSec < bars[0][0] || focus.windowStartSec - bars[bars.length - 1][0] > 86400 * 2);

  return (
    <section className="card overflow-hidden p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-fg">Price &amp; caller window</h2>
          {bars.length > 0 && (
            <span className="num rounded-full border border-line bg-panel2 px-2.5 py-0.5 text-[11px] text-mute">
              {report.candles.aggregate}
              {report.candles.timeframe === "minute" ? "m" : report.candles.timeframe === "hour" ? "h" : "d"} candles
            </span>
          )}
        </div>
        <CgBadge />
      </div>

      {bars.length > 0 ? (
        <>
          <div ref={boxRef} className="h-[300px] w-full sm:h-[380px]" />
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-mute">
            {focus ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-4 rounded-sm bg-cyan/25" />
                {focus.displayName}: past calls usually peaked {fmtWindow(focus.windowStartMin, focus.windowEndMin)} after posting
                {outOfRange ? " (outside the chart range)" : ""}
              </span>
            ) : (
              <span>No tracked caller posted this token.</span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="text-cyan">▲</span> call
            </span>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-line/70 bg-bg/60 p-4 text-sm text-mute">
          No price candles for this pool yet.
        </div>
      )}
    </section>
  );
}
