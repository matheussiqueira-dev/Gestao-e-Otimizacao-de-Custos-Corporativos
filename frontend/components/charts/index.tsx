"use client";

import dynamic from "next/dynamic";

/**
 * Chart.js (~70 kB gzip) loads in its own chunk, only when a chart renders,
 * keeping it out of each page's initial JavaScript.
 */

function ChartSkeleton() {
  return <div className="chart-skeleton" aria-hidden="true" />;
}

export const LineChart = dynamic(() => import("./chart-renderers").then((module) => module.LineChartRenderer), {
  ssr: false,
  loading: ChartSkeleton
});

export const BarChart = dynamic(() => import("./chart-renderers").then((module) => module.BarChartRenderer), {
  ssr: false,
  loading: ChartSkeleton
});

export const DoughnutChart = dynamic(() => import("./chart-renderers").then((module) => module.DoughnutChartRenderer), {
  ssr: false,
  loading: ChartSkeleton
});
