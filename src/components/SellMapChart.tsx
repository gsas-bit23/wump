"use client";
import { useEffect, useMemo, useRef } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import CgBadge from "./CgBadge";
import { fmtDurMin, fmtPct, fmtPrice, fmtSupplyPct, fmtUsd } from "@/lib/format";
import type { SellMap, SellWall } from "@/lib/types";

function fmtAxisPrice(p: number): string {
  if (!Number.isFinite(p) || p <= 0) return "";
  if (p >= 1) return p.toFixed(4);
  if (p >= 0.001) return p.toFixed(5);
  const n = Number(p.toPrecision(3));
  return n < 1e-4 ? n.toExponential(2) : String(n);
}

export default function SellMapChart({ map }: { map: SellMap }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  const bars = map.candles.bars;
  const walls = map.whales.walls;
  const kolSignals = map.kols.signals;
  const currentPrice = map.token.priceUsd ?? bars[bars.length - 1]?.[4] ?? 0;

  // Walls within a reasonable vertical scale around the candles (so price action stays legible)
  const visibleWalls = useMemo(() => {
    if (!bars.length) return walls;
    const highs = bars.map((b) => b[2]);
    const lows = bars.map((b) => b[3]);
    const maxH = Math.max(...highs, currentPrice);
    const minL = Math.min(...lows, currentPrice || Infinity);
    return walls.filter(
      (w) => w.centerPriceUsd >= minL * 0.25 && w.centerPriceUsd <= maxH * 3.5,
    );
  }, [bars, walls, currentPrice]);

  useEffect(() => {
    if (!boxRef.current || !bars.length) return;

    const highs = bars.map((b) => b[2]);
    const lows = bars.map((b) => b[3]);
    const barMax = Math.max(...highs);
    const barMin = Math.min(...lows);

    // Expand Y-axis slightly to show nearby sell walls (up to 2.2x barMax)
    const nearbyWallPrices = visibleWalls
      .map((w) => w.centerPriceUsd)
      .filter((p) => p <= barMax * 2.2 && p >= barMin * 0.45);
    const targetMax = nearbyWallPrices.length
      ? Math.max(barMax, ...nearbyWallPrices) * 1.06
      : barMax * 1.05;
    const targetMin = nearbyWallPrices.length
      ? Math.max(barMin * 0.5, Math.min(barMin, ...nearbyWallPrices) * 0.94)
      : Math.max(barMin * 0.5, barMin * 0.95);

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
      rightPriceScale: {
        borderColor: "#233362",
        scaleMargins: { top: 0.1, bottom: 0.18 },
      },
      timeScale: {
        borderColor: "#233362",
        timeVisible: true,
        secondsVisible: false,
      },
      localization: { priceFormatter: fmtAxisPrice },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#b8f53a",
      downColor: "#ff3d9a",
      borderVisible: false,
      wickUpColor: "#b8f53a",
      wickDownColor: "#ff3d9a",
      priceFormat: { type: "custom", formatter: fmtAxisPrice, minMove: 1e-12 },
      autoscaleInfoProvider: (
        orig: () => { priceRange: { minValue: number; maxValue: number } | null } | null,
      ) => {
        const r = orig();
        if (r?.priceRange) {
          r.priceRange.minValue = Math.min(r.priceRange.minValue, targetMin);
          r.priceRange.maxValue = Math.max(r.priceRange.maxValue, targetMax);
        }
        return r;
      },
    });

    const volSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: "vol",
      priceFormat: { type: "volume" },
      color: "#233362",
      lastValueVisible: false,
      priceLineVisible: false,
    });
    chart.priceScale("vol").applyOptions({
      scaleMargins: { top: 0.84, bottom: 0 },
    });

    // Dedupe timestamps ascending
    const dedup = new Map<number, (typeof bars)[number]>();
    for (const b of bars) dedup.set(b[0], b);
    const clean = [...dedup.values()].sort((a, b) => a[0] - b[0]);

    candleSeries.setData(
      clean.map((c) => ({
        time: c[0] as UTCTimestamp,
        open: c[1],
        high: c[2],
        low: c[3],
        close: c[4],
      })),
    );
    volSeries.setData(
      clean.map((c) => ({
        time: c[0] as UTCTimestamp,
        value: c[5],
        color: c[4] >= c[1] ? "rgba(184, 245, 58, 0.22)" : "rgba(255, 61, 154, 0.22)",
      })),
    );

    // Draw horizontal historical exit-habit clusters
    for (const w of visibleWalls) {
      const color = w.inSellZone ? "#ff3d9a" : w.supplyPct >= 6 ? "#ff9f43" : "#f6c235";
      const pctTag = w.inSellZone ? "AT/BELOW SPOT" : fmtPct(w.pctFromCurrent, 0);
      candleSeries.createPriceLine({
        price: w.centerPriceUsd,
        color,
        lineWidth: w.supplyPct >= 5 ? 2 : 1,
        lineStyle: w.inSellZone ? LineStyle.Solid : LineStyle.Dashed,
        axisLabelVisible: true,
        title: `🐋 ${fmtSupplyPct(w.supplyPct)} (${pctTag})`,
      });
    }

    // Draw KOL call markers & typical past peak timing markers
    const firstT = clean[0]?.[0] ?? 0;
    const lastT = clean[clean.length - 1]?.[0] ?? 0;
    const stepSec = clean.length >= 2 ? Math.max(60, clean[1][0] - clean[0][0]) : 900;

    const snapTime = (ts: number): UTCTimestamp => {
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
    // Plot up to 4 most recent / highest-scored KOL signals on the chart to keep candles legible
    const chartKols = [...kolSignals]
      .sort((a, b) => b.scored - a.scored)
      .slice(0, 4);
    for (const k of chartKols) {
      if (k.shillTsSec >= firstT - stepSec && k.shillTsSec <= lastT + stepSec) {
        markers.push({
          time: snapTime(k.shillTsSec),
          position: "belowBar",
          color: "#38bdf8",
          shape: "arrowUp",
          text: `KOL @${k.channel.slice(0, 10)}`,
        });
      }
      if (k.windowPeakSec >= firstT && k.windowPeakSec <= lastT + stepSec) {
        markers.push({
          time: snapTime(k.windowPeakSec),
          position: "aboveBar",
          color: "#ff3d9a",
          shape: "arrowDown",
          text: `Past med peak +${k.medTimeToPeakMin}m`,
        });
      }
    }
    markers.sort((a, b) => (a.time as number) - (b.time as number));
    createSeriesMarkers(candleSeries, markers);

    chart.timeScale().fitContent();
    chartRef.current = chart;

    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [bars, visibleWalls, kolSignals]);

  const activeKol = kolSignals.find((k) => k.windowStatus === "active" || k.windowStatus === "upcoming");

  return (
    <section className="card overflow-hidden p-4 sm:p-5">
      {/* Chart header bar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-fg">
            Historical Exit-Habit Map
          </h2>
          {map.candles.bars.length > 0 && (
            <span className="num rounded-full border border-line bg-panel2 px-2.5 py-0.5 text-[11px] text-mute">
              {map.candles.aggregate}
              {map.candles.timeframe === "minute" ? "m" : map.candles.timeframe === "hour" ? "h" : "d"} candles
            </span>
          )}
          {map.crowd.applicable && (
            <span className="rounded-full border border-cyan/40 bg-cyan/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan">
              Fresh grad ({map.crowd.ageBucket}) · {Math.round(map.crowd.heldPct * 100)}% held (n={map.crowd.n})
            </span>
          )}
          {activeKol && (
            <span className="rounded-full border border-pink/40 bg-pink/15 px-2.5 py-0.5 text-[11px] font-semibold text-pink">
              KOL past-call pattern (@{activeKol.channel}): median peak {fmtDurMin(activeKol.medTimeToPeakMin)}
            </span>
          )}
        </div>
        <CgBadge />
      </div>

      {/* Candlestick chart or fallback ladder if no candles */}
      {bars.length > 0 ? (
        <div className="relative">
          <div ref={boxRef} className="h-[320px] w-full sm:h-[400px]" />
          {/* Legend row */}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-mute">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-gold" />
              Past exit-habit cluster (above spot)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 bg-pink" />
              Past exit-habit cluster (at/below spot)
            </span>
            {kolSignals.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-cyan" />
                KOL call &amp; typical past peak timing
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-line/70 bg-bg/60 p-4 text-sm text-mute">
          No OHLCV candle history returned for this pool yet. Historical exit-habit clusters are listed below.
        </div>
      )}

      {/* Compact Historical Exit-Habit Ladder */}
      {walls.length > 0 && (
        <div className="mt-4 border-t border-line/70 pt-4">
          <div className="mb-2 flex items-center justify-between text-xs text-mute">
            <span className="font-semibold uppercase tracking-wider text-fg">
              Historical Exit-Habit Clusters ({walls.length})
            </span>
            <span className="num">
              Current: <strong className="text-fg">{fmtPrice(currentPrice)}</strong>
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {[...walls]
              .sort((a, b) => b.centerPriceUsd - a.centerPriceUsd)
              .map((w: SellWall) => {
                const barWidth = Math.min(100, Math.max(8, (w.supplyPct / Math.max(12, map.whales.coveredSupplyPct)) * 100));
                return (
                  <div
                    key={w.id}
                    className={`relative overflow-hidden rounded-xl border p-3 ${
                      w.inSellZone
                        ? "border-pink/50 bg-pink/10"
                        : "border-line bg-panel2/60"
                    }`}
                  >
                    <div
                      className={`pointer-events-none absolute inset-y-0 left-0 opacity-15 ${
                        w.inSellZone ? "bg-pink" : "bg-gold"
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                    <div className="relative flex items-baseline justify-between gap-2">
                      <span className="num text-sm font-bold text-fg">
                        {fmtPrice(w.centerPriceUsd)}
                      </span>
                      <span
                        className={`num rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          w.inSellZone
                            ? "bg-pink/25 text-pink"
                            : "bg-gold/20 text-gold"
                        }`}
                      >
                        {w.inSellZone ? "AT/BELOW SPOT" : fmtPct(w.pctFromCurrent, 0)}
                      </span>
                    </div>
                    <div className="relative mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs text-mute">
                      <span>
                        <strong className="num text-fg">{fmtSupplyPct(w.supplyPct)}</strong> supply ·{" "}
                        <span className="num">{fmtUsd(w.valueUsd)}</span>
                      </span>
                      <span className="num">
                        {w.whaleCount} {w.whaleCount === 1 ? "whale" : "whales"} · ~{w.weightedHabitMult.toFixed(1)}x
                      </span>
                    </div>
                    {w.liquidityRatio != null && (
                      <div className="relative mt-1 text-[11px] text-mute">
                        Cluster value vs pool liquidity:{" "}
                        <span
                          className={`num font-semibold ${
                            w.liquidityRatio >= 0.5 ? "text-pink" : "text-fg"
                          }`}
                        >
                          {Math.round(w.liquidityRatio * 100)}%
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </section>
  );
}
