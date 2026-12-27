import type { Metadata } from "next";
import { Suspense } from "react";

import { Loading } from "@/components/ui";
import { DashboardView } from "@/features/dashboard/dashboard-view";

export const metadata: Metadata = {
  title: "Painel de custos",
  description: "Projeção de fechamento do ano, causas do desvio orçamentário e oportunidades de corte, com filtros no endereço.",
  alternates: { canonical: "/dashboard" }
};

export default function DashboardPage() {
  // DashboardView reads the URL query (useSearchParams), so it renders below a Suspense boundary.
  return (
    <Suspense fallback={<Loading height={900}>Carregando o painel</Loading>}>
      <DashboardView />
    </Suspense>
  );
}
