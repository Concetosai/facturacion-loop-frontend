import React, { useEffect, useState } from 'react';
import { formatCurrencyCompact } from '../lib/formatters';

export interface MonthlyPoint {
  label: string;
  ingresos: number;
  egresos: number;
}

interface FinancialChartProps {
  data: MonthlyPoint[];
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export const FinancialChart: React.FC<FinancialChartProps> = ({ data }) => {
  const [activeIdx, setActiveIdx] = useState<number>(Math.max(0, data.length - 1));

  useEffect(() => {
    setActiveIdx(Math.max(0, data.length - 1));
  }, [data.length]);

  const width = 620;
  const height = 220;
  const padLeft = 56;
  const padRight = 22;
  const padTop = 20;
  const padBottom = 34;

  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxVal = Math.max(
    100000,
    ...data.map((d) => Math.max(d.ingresos, d.egresos))
  );
  const roundedMax = Math.ceil(maxVal / 50000) * 50000;

  const getX = (idx: number) =>
    data.length <= 1 ? padLeft + innerW / 2 : padLeft + (idx / (data.length - 1)) * innerW;
  const getY = (val: number) => padTop + innerH - (val / roundedMax) * innerH;

  const incomePts = data.map((d, i) => ({ x: getX(i), y: getY(d.ingresos) }));
  const expensePts = data.map((d, i) => ({ x: getX(i), y: getY(d.egresos) }));

  const incomeLine = buildSmoothPath(incomePts);
  const expenseLine = buildSmoothPath(expensePts);

  const areaPath =
    incomePts.length > 0
      ? `${incomeLine} L ${incomePts[incomePts.length - 1].x} ${padTop + innerH} L ${
          incomePts[0].x
        } ${padTop + innerH} Z`
      : '';

  const yTicks = [0, 0.33, 0.66, 1].map((ratio) => Math.round(roundedMax * ratio));
  const activePoint = data[activeIdx] || data[0];

  return (
    <div className="space-y-3">
      {activePoint && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#071A19] dark:text-[#F2F7F5]">
              <span className="w-2.5 h-0.5 bg-[#00D9C0] inline-block" />
              <span>Ingresos ({activePoint.label}):</span>
              <span className="font-mono-tabular font-semibold">
                {formatCurrencyCompact(activePoint.ingresos)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#172322]/75 dark:text-[#D9E8E2]/80">
              <span className="w-2.5 h-0.5 bg-[#C6A66B] inline-block" />
              <span>Compras y gastos:</span>
              <span className="font-mono-tabular font-semibold">
                {formatCurrencyCompact(activePoint.egresos)}
              </span>
            </span>
          </div>
          <span className="text-[#172322]/55 dark:text-[#D9E8E2]/55">
            Pasa el cursor o toca un mes para comparar
          </span>
        </div>
      )}

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label="Evolución mensual de ingresos frente a compras y gastos"
        >
          <defs>
            <linearGradient id="flIncomeArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#00D9C0" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#00D9C0" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal grid lines */}
          {yTicks.map((tick, idx) => {
            const y = getY(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity="0.1"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-current opacity-55 text-[10px] font-mono-tabular"
                >
                  {tick === 0 ? '$0' : `$${Math.round(tick / 1000)}k`}
                </text>
              </g>
            );
          })}

          {/* Area under income */}
          <path d={areaPath} fill="url(#flIncomeArea)" />

          {/* Expenses line (gold) */}
          <path
            d={expenseLine}
            fill="none"
            stroke="#C6A66B"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray="5 4"
          />

          {/* Income line (luminous aqua) */}
          <path
            d={incomeLine}
            fill="none"
            stroke="#00D9C0"
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Active vertical guide */}
          {incomePts[activeIdx] && (
            <line
              x1={incomePts[activeIdx].x}
              y1={padTop}
              x2={incomePts[activeIdx].x}
              y2={padTop + innerH}
              stroke="#55D6B0"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
          )}

          {/* Interactive points & month labels */}
          {data.map((d, idx) => {
            const x = getX(idx);
            const yInc = getY(d.ingresos);
            const yExp = getY(d.egresos);
            const isActive = idx === activeIdx;

            return (
              <g
                key={d.label}
                className="cursor-pointer"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => setActiveIdx(idx)}
              >
                <rect
                  x={x - 24}
                  y={padTop}
                  width="48"
                  height={innerH + padBottom}
                  fill="transparent"
                />
                <circle
                  cx={x}
                  cy={yExp}
                  r={isActive ? 4.5 : 3}
                  fill="#C6A66B"
                  stroke="#071A19"
                  strokeWidth="1.5"
                />
                <circle
                  cx={x}
                  cy={yInc}
                  r={isActive ? 6 : 4}
                  fill="#00D9C0"
                  stroke="#071A19"
                  strokeWidth="2"
                />
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  className={`fill-current text-[11px] ${
                    isActive ? 'opacity-100 font-semibold' : 'opacity-60'
                  }`}
                >
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
