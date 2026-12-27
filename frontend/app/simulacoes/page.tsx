import type { Metadata } from "next";

import { SimulationsView } from "@/features/simulations/simulations-view";
import { isDateWindowValid } from "@/lib/date";
import { isIsoDate } from "@/lib/server/demo/dates";

export const metadata: Metadata = {
  title: "Simulações de corte",
  description: "Encontre um plano de cortes para uma meta de economia, monte cenários por centro e categoria e compare o resultado.",
  alternates: { canonical: "/simulacoes" }
};

type SimulationsPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Accepts ?start=&end=&meta= from the dashboard; anything malformed is ignored. */
export default async function SimulationsPage({ searchParams }: SimulationsPageProps) {
  const { start, end, meta } = await searchParams;
  const window = { startDate: String(start ?? ""), endDate: String(end ?? "") };
  const target = Number(meta);
  return (
    <SimulationsView
      initialWindow={isIsoDate(window.startDate) && isIsoDate(window.endDate) && isDateWindowValid(window) ? window : null}
      initialTarget={Number.isFinite(target) && target > 0 ? target : null}
    />
  );
}
