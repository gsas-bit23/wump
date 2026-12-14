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
  if (!Number.isFinite(p) || p < 0) return "";
  // the auto-scaled axis can put a float-noise tick near zero (e.g. 6.78e-21); memecoin prices are never that small
  if (p < 1e-13) return "0";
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
        textColor: "#a59d90",
        fontFamily: "var(--font-jbmono), ui-monospace, monospace",
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(239, 232, 218, 0.05)" },
        horzLines: { color: "rgba(239, 232, 218, 0.05)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(255, 90, 31, 0.6)", labelBackgroundColor: "#ff5a1f" },
        horzLine: { color: "rgba(239, 232, 218, 0.35)", labelBackgroundColor: "#2c2824" },
      },
      rightPriceScale: { borderColor: "#2c2824", scaleMargins: { top: 0.1, bottom: 0.18 } },
      timeScale: { borderColor: "#2c2824", timeVisible: true, secondsVisible: false },
      localization: { priceFormatter: fmtAxisPrice },
    });

    // Caller window band (drawn first so candles sit on top)
    const band = chart.addSeries(HistogramSeries, {
      priceScaleId: "band",
      lastValueVisible: false,
      priceLineVisible: false,
      color: "rgba(111, 231, 224, 0.16)",
    });
    chart.priceScale("band").applyOptions({ scaleMargins: { top: 0, bottom: 0 }, visible: false });

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: "#d4ff3a",
      downColor: "#ff5a1f",
      borderVisible: false,
      wickUpColor: "#d4ff3a",
      wickDownColor: "#ff5a1f",
      priceFormat: { type: "custom", formatter: fmtAxisPrice, minMove: 1e-12 },
    });

    const vol = chart.addSeries(HistogramSeries, {
      priceScaleId: "vol",
      priceFormat: { type: "volume" },
      color: "#2c2824",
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
        color: c[4] >= c[1] ? "rgba(212, 255, 58, 0.2)" : "rgba(255, 90, 31, 0.22)",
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
        color: isFocus ? "#6fe7e0" : "#a59d90",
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
    <section className="panel overflow-hidden p-5 sm:p-6" aria-labelledby="chart-h">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="chart-h" className="display text-2xl">
            Price &amp; caller <span className="serif text-tide">window</span>
          </h2>
          {bars.length > 0 && (
            <span className="num border border-rule px-2 py-0.5 text-[11px] text-dust">
              {report.candles.aggregate}
              {report.candles.timeframe === "minute" ? "m" : report.candles.timeframe === "hour" ? "h" : "d"} candles
            </span>
          )}
        </div>
        <CgBadge />
      </div>

      {bars.length > 0 ? (
        <>
          <div className="relative h-[300px] w-full overflow-hidden sm:h-[400px]">
            <div ref={boxRef} className="h-full w-full" />
            {/* reveal wipe: an ink shutter with a molten scan edge slides off the chart (transform only) */}
            <div aria-hidden="true" className="chart-wipe pointer-events-none absolute inset-0 bg-ink-2">
              <span className="absolute inset-y-0 left-0 w-[2px] bg-molten" />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[11px] text-dust">
            {focus ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-4 bg-tide/30" />
                {focus.displayName}: past calls usually peaked {fmtWindow(focus.windowStartMin, focus.windowEndMin)} after posting
                {outOfRange ? " (outside the chart range)" : ""}
              </span>
            ) : (
              <span>No tracked caller posted this token.</span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="text-tide">▲</span> call
            </span>
          </div>
        </>
      ) : (
        <div className="border border-rule bg-ink p-4 text-sm text-dust">No price candles for this pool yet.</div>
      )}
    </section>
  );
}
