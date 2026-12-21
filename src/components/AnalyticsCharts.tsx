import { useState } from 'react';
import type { DashboardMetrics, RiskLevel } from '../types.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';

interface ChartProps {
  metrics: DashboardMetrics;
  onSelectRiskTier?: (tier: RiskLevel) => void;
}

type TrendMode = 'count' | 'volume' | 'avgRisk';

/**
 * Generates a smooth monotone-like cubic Bezier SVG path through points.
 */
function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function VolumeTrendChart({ metrics }: ChartProps) {
  const { currency, formatCompactMoney } = useCurrency();
  const data = metrics.volumeTrend;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [mode, setMode] = useState<TrendMode>('count');

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-slate-500">
        No transaction history available yet.
      </div>
    );
  }

  const width = 760;
  const height = 256;
  const pad = { top: 20, right: 18, bottom: 32, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW;
  const getX = (i: number) => pad.left + (data.length > 1 ? i * stepX : plotW / 2);

  const primaryVals = data.map((d) =>
    mode === 'count' ? d.total : mode === 'volume' ? d.volume : d.avgRisk
  );
  const secondaryVals = data.map((d) => (mode === 'count' ? d.suspicious + d.blocked : 0));

  const rawMax = Math.max(mode === 'avgRisk' ? 100 : 4, ...primaryVals);
  const maxVal = mode === 'avgRisk' ? 100 : Math.ceil(rawMax * 1.12);
  const getY = (val: number) => pad.top + plotH - (val / maxVal) * plotH;

  const primaryPts = primaryVals.map((v, i) => ({ x: getX(i), y: getY(v) }));
  const primaryLine = buildSmoothPath(primaryPts);
  const primaryArea = `${primaryLine} L ${getX(data.length - 1)} ${pad.top + plotH} L ${getX(0)} ${pad.top + plotH} Z`;

  const secondaryPts = secondaryVals.map((v, i) => ({ x: getX(i), y: getY(v) }));
  const secondaryLine = buildSmoothPath(secondaryPts);
  const secondaryArea = `${secondaryLine} L ${getX(data.length - 1)} ${pad.top + plotH} L ${getX(0)} ${pad.top + plotH} Z`;

  const yTicks = [0, Math.round(maxVal / 2), maxVal];
  const activePoint = hoverIdx !== null ? data[hoverIdx] : null;

  const primaryStroke =
    mode === 'count' ? '#4F46E5' : mode === 'volume' ? '#0891B2' : '#EA580C';
  const primaryGradId =
    mode === 'count' ? 'fsNavyArea' : mode === 'volume' ? 'fsBlueArea' : 'fsRiskArea';

  return (
    <div className="relative flex h-full flex-col justify-between">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold tracking-tight text-[#0F1E33]">
            Transaction &amp; Fraud Detection Trend
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {mode === 'count'
              ? 'Smooth daily flow comparing total monitored vs. flagged activity'
              : mode === 'volume'
                ? `Daily gross ${currency.code} value processed across monitored channels`
                : 'Daily mean ML fraud risk score trajectory (0–100 scale)'}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { key: 'count', label: 'Count' },
              { key: 'volume', label: 'Volume' },
              { key: 'avgRisk', label: 'Avg Risk' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setMode(tab.key)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-all whitespace-nowrap ${
                mode === tab.key
                  ? 'bg-white text-[#0B192C] shadow-xs'
                  : 'text-slate-600 hover:text-[#0F1E33]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Daily transaction trend chart"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="fsNavyArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366F1" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="fsBlueArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.36" />
              <stop offset="100%" stopColor="#6366F1" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="fsRiskArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F97316" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#FBBF24" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="fsAmberArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#EC4899" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {yTicks.map((tick) => {
            const y = getY(tick);
            const label = mode === 'volume' ? formatCompactMoney(tick) : String(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={tick === 0 ? undefined : '4 4'}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  {label}
                </text>
              </g>
            );
          })}

          <path d={primaryArea} fill={`url(#${primaryGradId})`} />
          <path
            d={primaryLine}
            fill="none"
            stroke={primaryStroke}
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {mode === 'count' && (
            <>
              <path d={secondaryArea} fill="url(#fsAmberArea)" />
              <path
                d={secondaryLine}
                fill="none"
                stroke="#F43F5E"
                strokeWidth="2.25"
                strokeLinecap="round"
              />
            </>
          )}

          {data.map((d, i) => {
            const x = getX(i);
            const showLabel =
              data.length <= 8 || i === 0 || i === data.length - 1 || i % 2 === 0;
            return (
              <g key={d.date}>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 10}
                    textAnchor="middle"
                    className={
                      hoverIdx === i
                        ? 'fill-[#0B192C] text-[10px] font-semibold'
                        : 'fill-slate-500 text-[10px]'
                    }
                  >
                    {d.label}
                  </text>
                )}
                {hoverIdx === i && (
                  <>
                    <line
                      x1={x}
                      y1={pad.top}
                      x2={x}
                      y2={pad.top + plotH}
                      stroke="#94A3B8"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={x}
                      cy={primaryPts[i].y}
                      r="5"
                      fill={primaryStroke}
                      stroke="#FFFFFF"
                      strokeWidth="2.5"
                    />
                    {mode === 'count' && (
                      <circle
                        cx={x}
                        cy={secondaryPts[i].y}
                        r="4.5"
                        fill="#DC2626"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                    )}
                  </>
                )}
                <rect
                  x={x - stepX / 2}
                  y={pad.top}
                  width={Math.max(stepX, 24)}
                  height={plotH + 22}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoverIdx(i)}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Inline quiet legend */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: primaryStroke }}
            />
            {mode === 'count'
              ? 'Total Monitored'
              : mode === 'volume'
                ? 'Processed Volume'
                : 'Daily Avg Risk Score'}
          </span>
          {mode === 'count' && (
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-[#DC2626]" />
              Flagged &amp; Blocked
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          {data.length}-day rolling window
        </span>
      </div>

      {activePoint && (
        <div
          className="animate-fade-in pointer-events-none absolute top-16 right-4 z-10 rounded-lg border border-slate-200 bg-white/95 px-3.5 py-2.5 text-xs shadow-lg backdrop-blur-sm"
          style={{ minWidth: 184 }}
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-slate-100 pb-1">
            <span className="font-semibold text-[#0F1E33]">{activePoint.label}</span>
            <span className="font-mono text-[11px] text-slate-500">
              {formatCompactMoney(activePoint.volume)}
            </span>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between gap-4 text-slate-600">
              <span>Monitored</span>
              <span className="font-mono font-semibold text-[#0F1E33] tabular-nums">
                {activePoint.total} tx
              </span>
            </div>
            <div className="flex justify-between gap-4 text-slate-600">
              <span>Legitimate</span>
              <span className="font-mono text-[#15803D] tabular-nums">
                {activePoint.legitimate}
              </span>
            </div>
            <div className="flex justify-between gap-4 text-slate-600">
              <span>Suspicious / Blocked</span>
              <span className="font-mono text-[#B91C1C] tabular-nums">
                {activePoint.suspicious + activePoint.blocked}
              </span>
            </div>
            <div className="flex justify-between gap-4 text-slate-600">
              <span>Avg Risk</span>
              <span className="font-mono font-medium text-[#B45309] tabular-nums">
                {activePoint.avgRisk}/100
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function RiskDistributionChart({ metrics, onSelectRiskTier }: ChartProps) {
  const [activeTier, setActiveTier] = useState<string | null>(null);
  const total = Math.max(1, metrics.totalTransactions);
  const items = metrics.riskDistribution;

  const colors: Record<string, string> = {
    'Low Risk': '#10B981',
    'Medium Risk': '#F59E0B',
    'High Risk': '#F43F5E',
  };

  const radius = 64;
  const strokeWidth = 17;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const segments = items.map((item) => {
    const ratio = item.count / total;
    const length = ratio * circumference;
    const seg = { ...item, length, offset: cumulativeOffset, color: colors[item.level] };
    cumulativeOffset += length;
    return seg;
  });

  const focused = activeTier ? items.find((i) => i.level === activeTier) : null;

  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <h3 className="text-[15px] font-semibold tracking-tight text-[#0F1E33]">
          Risk Tier Breakdown
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Click any tier to filter matching transactions
        </p>
      </div>

      <div className="my-4 flex flex-col items-center justify-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
        <div className="relative h-44 w-44 shrink-0">
          <svg
            viewBox="0 0 180 180"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label="Risk distribution donut chart"
          >
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke="#EEF2F6"
              strokeWidth={strokeWidth}
            />
            {segments.map((seg) => (
              <circle
                key={seg.level}
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={activeTier === seg.level ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={`${Math.max(0, seg.length - 3)} ${circumference}`}
                strokeDashoffset={-seg.offset}
                className="cursor-pointer transition-all duration-150"
                style={{ opacity: activeTier && activeTier !== seg.level ? 0.45 : 1 }}
                onMouseEnter={() => setActiveTier(seg.level)}
                onMouseLeave={() => setActiveTier(null)}
                onClick={() => onSelectRiskTier?.(seg.level)}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-2xl font-bold text-[#0F1E33] tabular-nums">
              {focused ? `${focused.percentage}%` : metrics.avgRiskScore}
            </span>
            <span className="mt-0.5 text-[11px] font-medium text-slate-500">
              {focused ? focused.level : 'Avg Score'}
            </span>
          </div>
        </div>

        <div className="w-full space-y-2.5 sm:max-w-[220px]">
          {items.map((item) => (
            <button
              key={item.level}
              type="button"
              onMouseEnter={() => setActiveTier(item.level)}
              onMouseLeave={() => setActiveTier(null)}
              onClick={() => onSelectRiskTier?.(item.level)}
              className={`group flex w-full flex-col gap-1.5 rounded-lg border px-3 py-2 text-left transition-all ${
                activeTier === item.level
                  ? 'border-slate-300 bg-slate-50 shadow-xs'
                  : 'border-slate-100 hover:border-slate-200 hover:bg-slate-50/70'
              }`}
            >
              <div className="flex w-full items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-semibold text-[#0F1E33]">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: colors[item.level] }}
                  />
                  {item.level}
                </span>
                <span className="font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                  {item.count} · {item.percentage}%
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(3, item.percentage)}%`,
                    backgroundColor: colors[item.level],
                  }}
                />
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500">
        <span>Total scored records</span>
        <span className="font-mono font-semibold text-[#0F1E33] tabular-nums">
          {metrics.totalTransactions.toLocaleString()} tx
        </span>
      </div>
    </div>
  );
}

export function ScoreHistogramChart({ metrics }: ChartProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const buckets = metrics.scoreHistogram;
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));

  const getColor = (rangeStart: number) => {
    if (rangeStart >= 70) return '#F43F5E';
    if (rangeStart >= 40) return '#F59E0B';
    return '#6366F1';
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold tracking-tight text-[#0F1E33]">
            Risk Score Distribution
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Transaction density across 0–100 ML probability bands
          </p>
        </div>
        <span className="font-mono text-xs font-medium text-[#0F1E33] tabular-nums">
          {hovered !== null && buckets[hovered]
            ? `Score ${buckets[hovered].bucket}: ${buckets[hovered].count} tx`
            : `Median window: 0–100`}
        </span>
      </div>

      <div className="flex h-48 items-end gap-2 pt-3">
        {buckets.map((b, idx) => {
          const pct = Math.max(b.count > 0 ? 10 : 3, (b.count / maxCount) * 100);
          const isActive = hovered === idx;
          return (
            <div
              key={b.bucket}
              className="flex h-full flex-1 cursor-pointer flex-col items-center justify-end gap-1.5"
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
            >
              <span
                className={`font-mono text-[10px] tabular-nums transition-colors ${
                  isActive ? 'font-semibold text-[#0F1E33]' : 'text-slate-400'
                }`}
              >
                {b.count > 0 ? b.count : ''}
              </span>
              <div className="relative flex w-full flex-1 items-end rounded-t-md bg-slate-50">
                <div
                  className="w-full rounded-t-md transition-all duration-200"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: getColor(b.rangeStart),
                    opacity: hovered === null ? 0.88 : isActive ? 1 : 0.35,
                    transform: isActive ? 'scaleY(1.03)' : 'scaleY(1)',
                    transformOrigin: 'bottom',
                  }}
                />
              </div>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  isActive ? 'font-semibold text-[#0F1E33]' : 'text-slate-400'
                }`}
              >
                {b.rangeStart}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LocationRiskChart({ metrics }: ChartProps) {
  const locs = metrics.topLocations;
  const maxTotal = Math.max(1, ...locs.map((l) => l.total));

  return (
    <div>
      <div className="mb-4">
        <h3 className="text-[15px] font-semibold tracking-tight text-[#0F1E33]">
          Geographic Exposure
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Transaction hubs ranked by flagged anomaly count &amp; mean risk
        </p>
      </div>

      <div className="space-y-3.5">
        {locs.map((loc) => {
          const totalPct = (loc.total / maxTotal) * 100;
          const flaggedPct = loc.total > 0 ? (loc.flagged / loc.total) * 100 : 0;
          const barColor =
            loc.avgRisk >= 60 ? '#F43F5E' : loc.avgRisk >= 35 ? '#F59E0B' : '#0891B2';
          return (
            <div key={loc.location} className="group space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-[#0F1E33]">
                  {loc.location}
                  <span className="ml-1.5 font-normal text-slate-400">· {loc.country}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums">
                  {loc.flagged}/{loc.total} flagged · avg{' '}
                  <span
                    className="font-semibold"
                    style={{ color: barColor }}
                  >
                    {loc.avgRisk}
                  </span>
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="relative h-full overflow-hidden rounded-full bg-slate-300/70 transition-all duration-300"
                  style={{ width: `${Math.max(8, totalPct)}%` }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${flaggedPct}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
