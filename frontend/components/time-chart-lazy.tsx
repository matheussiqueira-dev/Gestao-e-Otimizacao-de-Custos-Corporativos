"use client";

import dynamic from "next/dynamic";

import { Loading } from "./ui";

/** Loads the chart code with the data, not with the page. */
export const TimeChart = dynamic(() => import("./time-chart").then((module) => module.TimeChart), {
  loading: () => <Loading height={330}>Carregando o gráfico</Loading>
});
