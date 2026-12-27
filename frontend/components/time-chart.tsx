"use client";

import { type PointerEvent, useEffect, useId, useRef, useState } from "react";

import { formatCompactCurrency, formatCurrency, formatMonthLabel, formatShortMonth } from "@/lib/format";

export type ChartSeries = {
  name: string;
  values: Array<number | null>;
  variant: "actual" | "projection" | "plan";
};

export type TimeChartData = {
  /** First day of each month. */
  months: string[];
  series: ChartSeries[];
  /** Range around the projection; both ends are null outside it. */
  band?: { name: string; lower: Array<number | null>; upper: Array<number | null> };
};

const HEIGHT = 280;
const MARGIN = { top: 12, right: 16, bottom: 28, left: 72 };

/** Round axis steps (1, 2, 2.5, 5 x 10^n), always from zero. */
export function axisTicks(max: number, count = 4): number[] {
  if (!(max > 0)) {
    return [0];
  }
  const rough = max / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((factor) => factor * power >= rough) ?? 10) * power;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, index) => index * step);
}

/** Splits a series into runs of consecutive values, so gaps are not bridged. */
function segments(values: Array<number | null>): Array<Array<{ index: number; value: number }>> {
  const runs: Array<Array<{ index: number; value: number }>> = [];
  values.forEach((value, index) => {
    if (value === null) {
      return;
    }
    if (index > 0 && values[index - 1] !== null && runs.length > 0) {
      runs[runs.length - 1].push({ index, value });
    } else {
      runs.push([{ index, value }]);
    }
  });
  return runs;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.round(entry.contentRect.width))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** Monthly values as lines, with the exact numbers on hover and in a table below. */
export function TimeChart({ data, ariaLabel }: { data: TimeChartData; ariaLabel: string }) {
  const { ref, width } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const clipId = useId();

  const { months, series, band } = data;
  const all = [...series.flatMap((item) => item.values), ...(band?.upper ?? [])].filter((value): value is number => value !== null);
  const ticks = axisTicks(Math.max(0, ...all));
  const top = ticks[ticks.length - 1] || 1;
  const innerWidth = width - MARGIN.left - MARGIN.right;
  const slot = innerWidth / Math.max(1, months.length);
  const x = (index: number) => MARGIN.left + slot * (index + 0.5);
  const y = (value: number) => HEIGHT - MARGIN.bottom - (value / top) * (HEIGHT - MARGIN.top - MARGIN.bottom);
  const labelEvery = Math.ceil(52 / slot);

  const linePath = (item: ChartSeries) =>
    segments(item.values)
      .map((run) =>
        item.variant === "plan"
          ? run.map(({ index, value }, position) => `${position ? "L" : "M"}${x(index) - slot / 2} ${y(value)}H${x(index) + slot / 2}`).join("")
          : run.map(({ index, value }, position) => `${position ? "L" : "M"}${x(index)} ${y(value)}`).join("")
      )
      .join("");

  const bandPath = band
    ? segments(band.upper)
        .map((run) => {
          const lower = [...run].reverse().map(({ index }) => `L${x(index)} ${y(band.lower[index] ?? 0)}`);
          return `${run.map(({ index, value }, position) => `${position ? "L" : "M"}${x(index)} ${y(value)}`).join("")}${lower.join("")}Z`;
        })
        .join("")
    : "";

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const position = event.clientX - event.currentTarget.getBoundingClientRect().left - MARGIN.left;
    setActive(position < 0 || position > innerWidth ? null : Math.min(months.length - 1, Math.floor(position / slot)));
  };

  return (
    <figure className="chart">
      <figcaption className="legend">
        {series.map((item) => (
          <span key={item.name} className={`legend-item key-${item.variant}`}>
            {item.name}
          </span>
        ))}
        {band && <span className="legend-item key-band">{band.name}</span>}
      </figcaption>
      <div className="chart-canvas" ref={ref} style={{ height: HEIGHT }}>
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={ariaLabel}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setActive(null)}
        >
          <clipPath id={clipId}>
            <rect x={MARGIN.left} y={0} width={innerWidth} height={HEIGHT} />
          </clipPath>
          {ticks.map((tick) => (
            <g key={tick}>
              <line className="chart-grid" x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} />
              <text className="chart-text" x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
                {formatCompactCurrency(tick)}
              </text>
            </g>
          ))}
          {months.map((month, index) =>
            index % labelEvery === 0 ? (
              <text key={month} className="chart-text" x={x(index)} y={HEIGHT - 8} textAnchor="middle">
                {formatShortMonth(month)}
              </text>
            ) : null
          )}
          <g clipPath={`url(#${clipId})`}>
            {active !== null && <rect className="chart-active" x={x(active) - slot / 2} y={MARGIN.top} width={slot} height={HEIGHT - MARGIN.top - MARGIN.bottom} />}
            {bandPath && <path className="chart-band" d={bandPath} />}
            {[...series].reverse().map((item) => (
              <path key={item.name} className={`chart-line line-${item.variant}`} d={linePath(item)} />
            ))}
            {series
              .filter((item) => item.variant === "actual")
              .flatMap((item) =>
                item.values.map((value, index) =>
                  value === null ? null : <circle key={`${item.name}-${months[index]}`} className="chart-point" cx={x(index)} cy={y(value)} r={3.5} />
                )
              )}
          </g>
        </svg>
        {active !== null && (
          <div className="chart-tooltip" style={active < months.length / 2 ? { left: x(active) + slot / 2 } : { right: width - x(active) + slot / 2 }}>
            <strong>{formatMonthLabel(months[active])}</strong>
            {series.map((item) =>
              item.values[active] === null ? null : (
                <span key={item.name}>
                  {item.name}: {formatCurrency(item.values[active])}
                </span>
              )
            )}
            {band && band.lower[active] !== null && band.upper[active] !== null && (
              <span>
                {band.name}: {formatCompactCurrency(band.lower[active])} a {formatCompactCurrency(band.upper[active])}
              </span>
            )}
          </div>
        )}
      </div>
      <details className="chart-data">
        <summary>Ver os valores em tabela</summary>
        <div className="table-region" role="region" aria-label={`Valores: ${ariaLabel}`} tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Mês</th>
                {series.map((item) => (
                  <th key={item.name} scope="col" className="num">
                    {item.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map((month, index) => (
                <tr key={month}>
                  <th scope="row">{formatMonthLabel(month)}</th>
                  {series.map((item) => (
                    <td key={item.name} className="num">
                      {item.values[index] === null ? "" : formatCurrency(item.values[index])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
