import React, { useMemo, useState } from 'react';
import type { ForecastDataPoint } from '@/types/api';

interface ForecastConfidenceChartProps {
  points: ForecastDataPoint[];
  height?: number;
}

export const ForecastConfidenceChart: React.FC<ForecastConfidenceChartProps> = ({
  points,
  height = 230,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (!points.length) return null;
    const width = 760;
    const padLeft = 56;
    const padRight = 16;
    const padTop = 16;
    const padBottom = 28;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const rawMax = Math.max(...points.map((p) => Number(p.upper_bound_95 || 1)), 10);
    const maxVal = Math.ceil((rawMax * 1.1) / 10) * 10;

    const toY = (v: number) => padTop + plotH - (Math.max(0, v) / maxVal) * plotH;

    const coords = points.map((p, i) => {
      const x =
        points.length === 1
          ? padLeft + plotW / 2
          : padLeft + (i / (points.length - 1)) * plotW;
      return {
        x,
        yPred: toY(Number(p.predicted_amount)),
        yU95: toY(Number(p.upper_bound_95)),
        yL95: toY(Number(p.lower_bound_95)),
        yU80: toY(Number(p.upper_bound_80)),
        yL80: toY(Number(p.lower_bound_80)),
        point: p,
      };
    });

    const band95Path =
      `M ${coords.map((c) => `${c.x.toFixed(1)} ${c.yU95.toFixed(1)}`).join(' L ')} ` +
      `L ${[...coords].reverse().map((c) => `${c.x.toFixed(1)} ${c.yL95.toFixed(1)}`).join(' L ')} Z`;

    const band80Path =
      `M ${coords.map((c) => `${c.x.toFixed(1)} ${c.yU80.toFixed(1)}`).join(' L ')} ` +
      `L ${[...coords].reverse().map((c) => `${c.x.toFixed(1)} ${c.yL80.toFixed(1)}`).join(' L ')} Z`;

    const predLinePath = `M ${coords
      .map((c) => `${c.x.toFixed(1)} ${c.yPred.toFixed(1)}`)
      .join(' L ')}`;

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({
      y: padTop + plotH - r * plotH,
      label: `$${Math.round(maxVal * r).toLocaleString()}`,
    }));

    const xLabelIndices =
      points.length <= 4
        ? points.map((_, idx) => idx)
        : [0, Math.floor((points.length - 1) / 2), points.length - 1];

    return {
      width,
      height,
      padLeft,
      padTop,
      plotW,
      plotH,
      baselineY: padTop + plotH,
      coords,
      band95Path,
      band80Path,
      predLinePath,
      yTicks,
      xLabelIndices,
    };
  }, [points, height]);

  if (!chart) {
    return (
      <div className="h-52 flex items-center justify-center text-xs text-slate-400">
        Forecast telemetry unavailable.
      </div>
    );
  }

  const active = hoverIdx !== null ? chart.coords[hoverIdx] : null;

  return (
    <div className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        className="w-full h-auto overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {chart.yTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={chart.padLeft}
              x2={chart.width - 16}
              y1={t.y}
              y2={t.y}
              stroke="#e2e8f0"
              strokeWidth="1"
              strokeDasharray={i === 0 ? undefined : '3 3'}
            />
            <text
              x={chart.padLeft - 10}
              y={t.y + 3.5}
              textAnchor="end"
              className="fill-slate-400 text-[10px] font-mono"
            >
              {t.label}
            </text>
          </g>
        ))}

        {/* Shaded Confidence Bands */}
        <path d={chart.band95Path} fill="#0f766e" fillOpacity="0.08" />
        <path d={chart.band80Path} fill="#0f766e" fillOpacity="0.14" />

        {/* Projected Spend Trend Line */}
        <path
          d={chart.predLinePath}
          fill="none"
          stroke="#0f766e"
          strokeWidth="2.25"
          strokeLinecap="round"
        />

        {chart.xLabelIndices.map((idx) => {
          const item = chart.coords[idx];
          if (!item) return null;
          return (
            <text
              key={idx}
              x={item.x}
              y={chart.height - 6}
              textAnchor={
                idx === 0 ? 'start' : idx === chart.coords.length - 1 ? 'end' : 'middle'
              }
              className="fill-slate-400 text-[10px] font-mono"
            >
              {item.point.forecast_date.slice(5)}
            </text>
          );
        })}

        {active && (
          <g>
            <line
              x1={active.x}
              x2={active.x}
              y1={chart.padTop}
              y2={chart.baselineY}
              stroke="#94a3b8"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <circle cx={active.x} cy={active.yPred} r="6" fill="#0f766e" fillOpacity="0.18" />
            <circle cx={active.x} cy={active.yPred} r="3.5" fill="#0f766e" stroke="#ffffff" strokeWidth="1.5" />
          </g>
        )}

        {chart.coords.map((c, idx) => {
          const sliceW = chart.plotW / Math.max(chart.coords.length, 1);
          return (
            <rect
              key={idx}
              x={c.x - sliceW / 2}
              y={chart.padTop}
              width={Math.max(sliceW, 8)}
              height={chart.plotH}
              fill="transparent"
              className="cursor-crosshair"
              onMouseEnter={() => setHoverIdx(idx)}
            />
          );
        })}
      </svg>

      {active && (
        <div
          className="pointer-events-none absolute top-2 z-20 rounded-lg border border-slate-200 bg-white/95 backdrop-blur-xs px-3 py-2 shadow-lg text-[11px] font-mono"
          style={{
            left: `${Math.min(70, Math.max(8, (active.x / chart.width) * 100 - 10))}%`,
          }}
        >
          <div className="font-semibold text-slate-900 mb-1">{active.point.forecast_date}</div>
          <div className="flex justify-between gap-4 text-emerald-800 font-semibold">
            <span>Projected</span>
            <span>${Number(active.point.predicted_amount).toFixed(2)}</span>
          </div>
          <div className="mt-1 pt-1 border-t border-slate-100 text-[10px] text-slate-500 space-y-0.5">
            <div>
              80% Band: ${Number(active.point.lower_bound_80).toFixed(0)} – $
              {Number(active.point.upper_bound_80).toFixed(0)}
            </div>
            <div>
              95% Band: ${Number(active.point.lower_bound_95).toFixed(0)} – $
              {Number(active.point.upper_bound_95).toFixed(0)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
