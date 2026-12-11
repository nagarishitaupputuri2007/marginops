import React, { useMemo, useState } from 'react';
import type { DailySpendPoint } from '@/types/api';

interface SpendTrendChartProps {
  data: DailySpendPoint[];
  height?: number;
  accentColor?: string;
}

export const SpendTrendChart: React.FC<SpendTrendChartProps> = ({
  data,
  height = 230,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (!data.length) return null;
    const width = 760;
    const padLeft = 56;
    const padRight = 16;
    const padTop = 16;
    const padBottom = 28;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const values = data.map((d) => Math.max(0, Number(d.total)));
    const rawMax = Math.max(...values, 10);
    const maxVal = Math.ceil((rawMax * 1.12) / 10) * 10;

    const coords = data.map((d, i) => {
      const x =
        data.length === 1
          ? padLeft + plotW / 2
          : padLeft + (i / (data.length - 1)) * plotW;
      const val = Math.max(0, Number(d.total));
      const y = padTop + plotH - (val / maxVal) * plotH;
      return { x, y, val, point: d };
    });

    // Smooth cubic bezier spline path
    const buildLinePath = () => {
      if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
      let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
      for (let i = 0; i < coords.length - 1; i++) {
        const p0 = coords[i];
        const p1 = coords[i + 1];
        const cx = ((p0.x + p1.x) / 2).toFixed(1);
        d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
      }
      return d;
    };

    const linePath = buildLinePath();
    const baselineY = padTop + plotH;
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} L ${coords[0].x.toFixed(1)} ${baselineY} Z`;

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      y: padTop + plotH - ratio * plotH,
      label: `$${Math.round(maxVal * ratio).toLocaleString()}`,
    }));

    const xLabelIndices =
      data.length <= 4
        ? data.map((_, idx) => idx)
        : [0, Math.floor((data.length - 1) / 3), Math.floor(((data.length - 1) * 2) / 3), data.length - 1];

    return {
      width,
      height,
      padLeft,
      padTop,
      plotW,
      plotH,
      baselineY,
      coords,
      linePath,
      areaPath,
      yTicks,
      xLabelIndices,
    };
  }, [data, height]);

  if (!chart) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-slate-400">
        No daily spend telemetry available.
      </div>
    );
  }

  const active = hoverIdx !== null ? chart.coords[hoverIdx] : null;
  const gradId = 'spendAreaGrad';

  return (
    <div className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        className="w-full h-auto overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f766e" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#0f766e" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal Gridlines & Y Labels */}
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

        {/* Area & Spline */}
        <path d={chart.areaPath} fill={`url(#${gradId})`} />
        <path
          d={chart.linePath}
          fill="none"
          stroke="#0f766e"
          strokeWidth="2.25"
          strokeLinecap="round"
        />

        {/* X Axis Date Labels */}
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
              {item.point.date.slice(5)}
            </text>
          );
        })}

        {/* Hover Crosshair & Active Point */}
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
            <circle cx={active.x} cy={active.y} r="6" fill="#0f766e" fillOpacity="0.16" />
            <circle cx={active.x} cy={active.y} r="3.5" fill="#0f766e" stroke="#ffffff" strokeWidth="1.5" />
          </g>
        )}

        {/* Invisible Hover Columns */}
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

      {/* Floating Tooltip Card */}
      {active && (
        <div
          className="pointer-events-none absolute top-2 z-20 rounded-lg border border-slate-200 bg-white/95 backdrop-blur-xs px-3 py-2 shadow-lg text-[11px] font-mono"
          style={{
            left: `${Math.min(72, Math.max(8, (active.x / chart.width) * 100 - 10))}%`,
          }}
        >
          <div className="font-semibold text-slate-900 mb-1">{active.point.date}</div>
          <div className="flex items-center justify-between gap-4 text-slate-800 font-semibold">
            <span>Total</span>
            <span>${active.val.toFixed(2)}</span>
          </div>
          <div className="mt-1 pt-1 border-t border-slate-100 space-y-0.5 text-[10px] text-slate-500">
            <div className="flex justify-between gap-3">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> AWS
              </span>
              <span>${Number(active.point.AWS).toFixed(2)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-500" /> GCP
              </span>
              <span>${Number(active.point.GCP).toFixed(2)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" /> Azure
              </span>
              <span>${Number(active.point.Azure).toFixed(2)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
