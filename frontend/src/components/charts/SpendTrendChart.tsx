import React, { useMemo, useState } from 'react';
import type { DailySpendPoint } from '@/types/api';

interface SpendTrendChartProps {
  data: DailySpendPoint[];
  height?: number;
  dailyBudgetUsd?: number;
}

export const SpendTrendChart: React.FC<SpendTrendChartProps> = ({
  data,
  height = 230,
  dailyBudgetUsd,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (!data.length) return null;
    const width = 760;
    const padLeft = 56;
    const padRight = 16;
    const padTop = 18;
    const padBottom = 28;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const values = data.map((d) => Math.max(0, Number(d.total)));
    const budgetCap =
      dailyBudgetUsd !== undefined && Number.isFinite(dailyBudgetUsd) && dailyBudgetUsd > 0
        ? dailyBudgetUsd
        : null;
    const rawMax = Math.max(...values, budgetCap ?? 0, 10);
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

    const budgetY =
      budgetCap !== null ? padTop + plotH - (budgetCap / maxVal) * plotH : null;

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
      budgetCap,
      budgetY,
      yTicks,
      xLabelIndices,
    };
  }, [data, height, dailyBudgetUsd]);

  if (!chart) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-zinc-400">
        No daily spend telemetry available.
      </div>
    );
  }

  const active = hoverIdx !== null ? chart.coords[hoverIdx] : null;
  const gradId = 'spendAreaGrad';

  return (
    <div className="space-y-2.5 select-none">
      {/* Inline Micro-Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-200">
            <span className="h-2 w-2 rounded-full bg-teal-600 dark:bg-teal-400" /> Total Spend
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-600" /> AWS
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-600" /> GCP
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" /> Azure
          </span>
        </div>
        {chart.budgetCap !== null && (
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
            <span className="w-3 border-t border-dashed border-rose-500/80" />
            Daily target ${chart.budgetCap.toFixed(0)}/d
          </span>
        )}
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${chart.width} ${chart.height}`}
          className="w-full h-auto overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--mo-chart-line)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--mo-chart-line)" stopOpacity="0.01" />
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
                stroke="var(--mo-chart-grid)"
                strokeWidth="1"
                strokeDasharray={i === 0 ? undefined : '3 3'}
              />
              <text
                x={chart.padLeft - 10}
                y={t.y + 3.5}
                textAnchor="end"
                fill="var(--mo-chart-label)"
                className="text-[10px] font-mono"
              >
                {t.label}
              </text>
            </g>
          ))}

          {/* Daily Budget Cap Reference Line */}
          {chart.budgetY !== null && chart.budgetCap !== null && (
            <g>
              <line
                x1={chart.padLeft}
                x2={chart.width - 16}
                y1={chart.budgetY}
                y2={chart.budgetY}
                stroke="var(--mo-chart-cap)"
                strokeWidth="1.25"
                strokeDasharray="4 4"
              />
              <text
                x={chart.width - 18}
                y={chart.budgetY - 4}
                textAnchor="end"
                fill="var(--mo-chart-cap)"
                className="text-[9px] font-mono font-semibold"
              >
                ${chart.budgetCap.toFixed(0)}/d cap
              </text>
            </g>
          )}

          {/* Area & Spline */}
          <path d={chart.areaPath} fill={`url(#${gradId})`} />
          <path
            d={chart.linePath}
            fill="none"
            stroke="var(--mo-chart-line)"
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
                fill="var(--mo-chart-label)"
                className="text-[10px] font-mono"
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
                stroke="var(--mo-chart-crosshair)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle cx={active.x} cy={active.y} r="6" fill="var(--mo-chart-line)" fillOpacity="0.2" />
              <circle cx={active.x} cy={active.y} r="3.5" fill="var(--mo-chart-line)" stroke="var(--mo-surface)" strokeWidth="1.5" />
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
            className="pointer-events-none absolute top-2 z-20 rounded-lg border border-zinc-200/90 dark:border-zinc-700/80 bg-white/95 dark:bg-[#141418]/95 backdrop-blur-xs px-3 py-2 shadow-lg text-[11px] font-mono"
            style={{
              left: `${Math.min(72, Math.max(8, (active.x / chart.width) * 100 - 10))}%`,
            }}
          >
            <div className="font-semibold text-zinc-950 dark:text-zinc-50 mb-1">{active.point.date}</div>
            <div className="flex items-center justify-between gap-4 text-zinc-900 dark:text-zinc-100 font-semibold">
              <span>Total</span>
              <span>${active.val.toFixed(2)}</span>
            </div>
            <div className="mt-1 pt-1 border-t border-zinc-100 dark:border-zinc-800 space-y-0.5 text-[10px] text-zinc-500 dark:text-zinc-400">
              <div className="flex justify-between gap-3">
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-600" /> AWS
                </span>
                <span>${Number(active.point.AWS).toFixed(2)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-600" /> GCP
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
    </div>
  );
};
