"use client";

import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  type ChartData,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip
} from "chart.js";
import { Bar, Doughnut, Line } from "react-chartjs-2";

// Registered once when this module is first loaded (only on the client, via next/dynamic).
ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Tooltip, Legend);

type ChartProps<T extends "line" | "bar" | "doughnut"> = {
  data: ChartData<T>;
  /** Short description announced by screen readers in place of the canvas. */
  ariaLabel: string;
};

export function LineChartRenderer({ data, ariaLabel }: ChartProps<"line">) {
  return <Line data={data} aria-label={ariaLabel} role="img" />;
}

export function BarChartRenderer({ data, ariaLabel }: ChartProps<"bar">) {
  return <Bar data={data} aria-label={ariaLabel} role="img" />;
}

export function DoughnutChartRenderer({ data, ariaLabel }: ChartProps<"doughnut">) {
  return <Doughnut data={data} aria-label={ariaLabel} role="img" />;
}
